import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { recordAudit } from '@/server/audit'
import { ApiError, assertSameOrigin, clientIp, errorResponse, readJson } from '@/server/api'
import { verifyAgainstDummy, verifyPassword } from '@/server/auth/password'
import { rateLimit, resetRateLimit } from '@/server/auth/rate-limit'
import { SESSION_COOKIE, createSession, deleteSession, sessionCookieOptions } from '@/server/auth/session'
import { hashToken } from '@/server/auth/crypto'
import { getDb } from '@/server/db/client'

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
})

const MAX_FAILED_ATTEMPTS = 5
const LOCK_MINUTES = 15
// Same message for every failure, so the response doesn't reveal whether an email exists.
const INVALID = 'Invalid email or password.'

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const ip = clientIp(request)

    const ipLimit = rateLimit(`login:ip:${ip ?? 'unknown'}`, 30, 15 * 60_000)
    if (!ipLimit.allowed) throw new ApiError(429, `Too many sign-in attempts. Try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minutes.`)

    const { email, password } = await readJson(request, bodySchema)
    const emailLimit = rateLimit(`login:email:${email}`, 10, 15 * 60_000)
    if (!emailLimit.allowed) throw new ApiError(429, `Too many sign-in attempts. Try again in ${Math.ceil(emailLimit.retryAfterSeconds / 60)} minutes.`)

    const db = await getDb()
    const [user] = await db.query<{ id: string; email: string; passwordHash: string | null; status: string; locked: boolean }>(
      `SELECT id, email, password_hash AS "passwordHash", status, (locked_until IS NOT NULL AND locked_until > now()) AS locked
         FROM users WHERE email = $1`,
      [email],
    )

    const passwordOk = user?.passwordHash ? await verifyPassword(password, user.passwordHash) : await verifyAgainstDummy(password)

    if (!user || !passwordOk || user.status !== 'active' || user.locked) {
      let justLocked = false
      if (user && !passwordOk) {
        const [row] = await db.query<{ justLocked: boolean }>(
          `UPDATE users SET
             failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END,
             locked_until = CASE WHEN failed_login_count + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
           WHERE id = $1
           RETURNING (failed_login_count = 0 AND locked_until > now()) AS "justLocked"`,
          [user.id, MAX_FAILED_ATTEMPTS, LOCK_MINUTES],
        )
        justLocked = row?.justLocked === true
      }
      const reason = !user ? 'unknown_email' : user.status !== 'active' ? 'deactivated' : user.locked ? 'locked' : 'wrong_password'
      await recordAudit(db, { actorId: user?.id ?? null, actorEmail: email, action: 'auth.login_failed', targetType: 'session', details: { reason }, ip })
      if (justLocked) {
        await recordAudit(db, {
          actorId: user!.id, actorEmail: email, action: 'auth.account_locked', targetType: 'user', targetId: user!.id,
          details: { failedAttempts: MAX_FAILED_ATTEMPTS, minutes: LOCK_MINUTES }, ip,
        })
      }
      if (user?.locked && passwordOk) throw new ApiError(423, `This account is temporarily locked after too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`)
      throw new ApiError(401, INVALID)
    }

    const token = await db.transaction(async (tx) => {
      // Rotate: drop the session the browser already had (prevents session fixation).
      const previous = request.cookies.get(SESSION_COOKIE)?.value
      if (previous) await deleteSession(tx, hashToken(previous))
      await tx.query(`UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1`, [user.id])
      await recordAudit(tx, { actorId: user.id, actorEmail: user.email, action: 'auth.login', targetType: 'session', ip })
      return createSession(tx, user.id, { ip, userAgent: request.headers.get('user-agent') })
    })
    resetRateLimit(`login:email:${email}`)

    const response = NextResponse.json({ ok: true })
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions())
    response.headers.set('Cache-Control', 'no-store')
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
