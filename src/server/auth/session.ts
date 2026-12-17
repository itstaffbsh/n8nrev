import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Permission, Role } from '@/lib/auth/permissions'
import { can } from '@/lib/auth/permissions'
import { SESSION_COOKIE } from '@/lib/auth/cookie'
import { serverConfig } from '@/server/config'
import { getDb, type Queryable } from '@/server/db/client'
import { hashToken, newToken } from './crypto'

/**
 * Sessions: a random token in an HttpOnly cookie; the database stores only its hash.
 * A session ends after SESSION_IDLE_MINUTES without activity or SESSION_MAX_HOURS in total,
 * when the user signs out, changes password, or is deactivated.
 */

export { SESSION_COOKIE }

export interface SessionUser {
  id: string
  email: string
  name: string
  role: Role
  /** Areas this user may see; null = all areas. */
  areaAccess: string[] | null
  sessionId: string
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: serverConfig.isProduction,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: serverConfig.SESSION_MAX_HOURS * 3600,
  }
}

export async function createSession(db: Queryable, userId: string, meta: { ip: string | null; userAgent: string | null }): Promise<string> {
  const token = newToken()
  await db.query(
    `INSERT INTO sessions (id, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(hours => $3), $4, $5)`,
    [hashToken(token), userId, serverConfig.SESSION_MAX_HOURS, meta.ip, meta.userAgent?.slice(0, 300) ?? null],
  )
  // Housekeeping: drop expired sessions now and then.
  if (Math.random() < 0.05) await db.query(`DELETE FROM sessions WHERE expires_at < now()`)
  return token
}

export async function validateSessionToken(db: Queryable, token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 100) return null
  const sessionId = hashToken(token)
  const [row] = await db.query<Omit<SessionUser, 'sessionId'> & { idleSeconds: number }>(
    `SELECT u.id, u.email, u.name, u.role, u.area_access AS "areaAccess",
            extract(epoch FROM now() - s.last_seen_at)::int AS "idleSeconds"
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1
        AND s.expires_at > now()
        AND s.last_seen_at > now() - make_interval(mins => $2)
        AND u.status = 'active'`,
    [sessionId, serverConfig.SESSION_IDLE_MINUTES],
  )
  if (!row) return null
  // Sliding idle timeout; only write when it matters, to keep requests cheap.
  if (row.idleSeconds > 60) await db.query(`UPDATE sessions SET last_seen_at = now() WHERE id = $1`, [sessionId])
  return { id: row.id, email: row.email, name: row.name, role: row.role, areaAccess: row.areaAccess, sessionId }
}

export async function deleteSession(db: Queryable, sessionId: string): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE id = $1`, [sessionId])
}

export async function deleteUserSessions(db: Queryable, userId: string, exceptSessionId?: string): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2`, [userId, exceptSessionId ?? null])
}

/** Current user for server components (cached for the duration of one request). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  return validateSessionToken(await getDb(), token)
})

/** For pages: signed-in user, or redirect to the login page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return user
}

/** For pages: user with a permission, or the "no access" page. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser()
  if (!can(user.role, permission)) redirect('/access-denied')
  return user
}
