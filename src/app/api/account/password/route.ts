import { NextResponse } from 'next/server'
import { z } from 'zod'
import { passwordSchema } from '@/lib/auth/password-policy'
import { recordAudit } from '@/server/audit'
import { ApiError, readJson, withApi } from '@/server/api'
import { hashPassword, verifyPassword } from '@/server/auth/password'
import { deleteUserSessions } from '@/server/auth/session'

const bodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
})

/** Change your own password. Requires the current password; signs out your other sessions. */
export const POST = withApi({ rateLimitPerMinute: 5 }, async ({ request, db, user, ip }) => {
  const { currentPassword, newPassword } = await readJson(request, bodySchema)
  const [row] = await db.query<{ hash: string | null }>(`SELECT password_hash AS hash FROM users WHERE id = $1`, [user.id])
  if (!row?.hash || !(await verifyPassword(currentPassword, row.hash))) {
    throw new ApiError(400, 'Please check the highlighted fields', [{ field: 'currentPassword', message: 'Current password is incorrect' }])
  }
  if (currentPassword === newPassword) {
    throw new ApiError(400, 'Please check the highlighted fields', [{ field: 'newPassword', message: 'Choose a password you have not used here' }])
  }
  const hash = await hashPassword(newPassword)
  await db.transaction(async (tx) => {
    await tx.query(`UPDATE users SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`, [user.id, hash])
    await deleteUserSessions(tx, user.id, user.sessionId)
    await recordAudit(tx, { actorId: user.id, actorEmail: user.email, action: 'auth.password_changed', targetType: 'user', targetId: user.id, ip })
  })
  return NextResponse.json({ ok: true })
})
