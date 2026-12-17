import 'server-only'
import type { Queryable } from '@/server/db/client'
import { hashToken, newToken } from './crypto'

export type TokenPurpose = 'invite' | 'reset'

const LIFETIME_HOURS: Record<TokenPurpose, number> = { invite: 72, reset: 1 }

/**
 * Creates a one-time link token for setting a password. Any earlier unused token for the same
 * user is invalidated, so only the newest link works.
 */
export async function createPasswordToken(db: Queryable, userId: string, purpose: TokenPurpose, createdBy: string | null): Promise<string> {
  const token = newToken()
  await db.query(`UPDATE password_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId])
  await db.query(
    `INSERT INTO password_tokens (id, user_id, purpose, expires_at, created_by)
     VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5)`,
    [hashToken(token), userId, purpose, LIFETIME_HOURS[purpose], createdBy],
  )
  return token
}

export interface TokenInfo {
  userId: string
  email: string
  name: string
  purpose: TokenPurpose
}

/** Looks up a valid (unused, unexpired, active user) token without consuming it. */
export async function findPasswordToken(db: Queryable, token: string): Promise<TokenInfo | null> {
  const [row] = await db.query<TokenInfo>(
    `SELECT t.user_id AS "userId", u.email, u.name, t.purpose
       FROM password_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.id = $1 AND t.used_at IS NULL AND t.expires_at > now() AND u.status = 'active'`,
    [hashToken(token)],
  )
  return row ?? null
}

/** Marks the token used. Returns false if it was already used (protects against double submit). */
export async function consumePasswordToken(db: Queryable, token: string): Promise<boolean> {
  const rows = await db.query(`UPDATE password_tokens SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [hashToken(token)])
  return rows.length === 1
}
