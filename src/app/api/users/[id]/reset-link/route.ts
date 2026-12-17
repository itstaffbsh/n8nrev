import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withApi } from '@/server/api'
import { createResetLink } from '@/server/users/service'

/** Creates a one-time link the admin passes to the user (no email service is configured). */
export const POST = withApi<{ id: string }>({ permission: 'users:manage', rateLimitPerMinute: 10 }, async ({ db, user, params, ip }) => {
  return NextResponse.json(await createResetLink(db, user, z.string().uuid().parse(params.id), ip))
})
