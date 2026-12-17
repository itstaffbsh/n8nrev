import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { passwordSchema } from '@/lib/auth/password-policy'
import { recordAudit } from '@/server/audit'
import { ApiError, assertSameOrigin, clientIp, errorResponse, readJson } from '@/server/api'
import { hashPassword } from '@/server/auth/password'
import { rateLimit } from '@/server/auth/rate-limit'
import { deleteUserSessions } from '@/server/auth/session'
import { consumePasswordToken, findPasswordToken } from '@/server/auth/tokens'
import { getDb } from '@/server/db/client'

/** Set a password using a one-time invite/reset link. Public: the token is the proof. */
const bodySchema = z.object({
  token: z.string().min(20).max(100),
  password: passwordSchema,
})

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const ip = clientIp(request)
    const limit = rateLimit(`password-link:${ip ?? 'unknown'}`, 10, 15 * 60_000)
    if (!limit.allowed) throw new ApiError(429, 'Too many attempts. Please try again later.')

    const { token, password } = await readJson(request, bodySchema)
    const db = await getDb()
    const info = await findPasswordToken(db, token)
    if (!info) throw new ApiError(400, 'This link is invalid or has expired. Ask an administrator for a new one.')
    if (password.toLowerCase().includes(info.email.split('@')[0]!.toLowerCase())) {
      throw new ApiError(400, 'Please check the highlighted fields', [{ field: 'password', message: 'Do not use your email name in the password' }])
    }

    const hash = await hashPassword(password)
    await db.transaction(async (tx) => {
      if (!(await consumePasswordToken(tx, token))) throw new ApiError(400, 'This link has already been used.')
      await tx.query(
        `UPDATE users SET password_hash = $2, password_changed_at = now(), failed_login_count = 0, locked_until = NULL, updated_at = now()
          WHERE id = $1`,
        [info.userId, hash],
      )
      // A new password signs the user out everywhere.
      await deleteUserSessions(tx, info.userId)
      await recordAudit(tx, { actorId: info.userId, actorEmail: info.email, action: 'auth.password_set', targetType: 'user', targetId: info.userId, details: { via: info.purpose }, ip })
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
