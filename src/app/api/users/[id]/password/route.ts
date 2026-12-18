import { NextResponse } from 'next/server'
import { z } from 'zod'
import { resetPasswordSchema } from '@/lib/users/schemas'
import { readJson, withApi } from '@/server/api'
import { resetUserPassword } from '@/server/users/service'

/** Directly sets a new password for a user (used from /data-admin). Signs out their active sessions. */
export const POST = withApi<{ id: string }>({ permission: 'users:manage', rateLimitPerMinute: 15 }, async ({ request, db, user, params, ip }) => {
  const { password } = await readJson(request, resetPasswordSchema)
  const updated = await resetUserPassword(db, user, z.string().uuid().parse(params.id), password, ip)
  return NextResponse.json({ user: updated })
})
