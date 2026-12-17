import { NextResponse } from 'next/server'
import { createUserSchema } from '@/lib/users/schemas'
import { readJson, withApi } from '@/server/api'
import { createUser, listUsers } from '@/server/users/service'

export const GET = withApi({ permission: 'users:view' }, async ({ db }) => NextResponse.json({ users: await listUsers(db) }))

export const POST = withApi({ permission: 'users:manage', rateLimitPerMinute: 20 }, async ({ request, db, user, ip }) => {
  const input = await readJson(request, createUserSchema)
  return NextResponse.json(await createUser(db, user, input, ip), { status: 201 })
})
