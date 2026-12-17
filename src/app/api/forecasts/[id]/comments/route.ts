import { NextResponse } from 'next/server'
import { z } from 'zod'
import { commentSchema } from '@/lib/forecast/schemas'
import { readJson, withApi } from '@/server/api'
import { addComment, assertPortfolioAccess } from '@/server/forecast/service'

export const POST = withApi<{ id: string }>({ permission: 'forecast:edit', rateLimitPerMinute: 30 }, async ({ request, db, user, params, ip }) => {
  assertPortfolioAccess(user)
  const { body } = await readJson(request, commentSchema)
  await addComment(db, user, z.string().uuid().parse(params.id), body, ip)
  return NextResponse.json({ ok: true }, { status: 201 })
})
