import { NextResponse } from 'next/server'
import { z } from 'zod'
import { updateUserSchema } from '@/lib/users/schemas'
import { ApiError, readJson, withApi } from '@/server/api'
import { getUser, updateUser } from '@/server/users/service'

const idSchema = z.string().uuid()

export const GET = withApi<{ id: string }>({ permission: 'users:view' }, async ({ db, params }) => {
  const user = await getUser(db, idSchema.parse(params.id))
  if (!user) throw new ApiError(404, 'User not found')
  return NextResponse.json({ user })
})

export const PATCH = withApi<{ id: string }>({ permission: 'users:manage', rateLimitPerMinute: 30 }, async ({ request, db, user, params, ip }) => {
  const input = await readJson(request, updateUserSchema)
  return NextResponse.json({ user: await updateUser(db, user, idSchema.parse(params.id), input, ip) })
})
