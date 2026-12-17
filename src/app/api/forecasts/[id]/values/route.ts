import { NextResponse } from 'next/server'
import { z } from 'zod'
import { editValuesSchema } from '@/lib/forecast/schemas'
import { readJson, withApi } from '@/server/api'
import { assertPortfolioAccess, changeValues } from '@/server/forecast/service'

const bodySchema = z.intersection(editValuesSchema, z.object({ mode: z.enum(['adjust', 'override']) }))

/** Adjust a draft (analyst+) or override an approved forecast (approver). A reason is always required. */
export const POST = withApi<{ id: string }>({ permission: 'forecast:edit', rateLimitPerMinute: 20 }, async ({ request, db, user, params, ip }) => {
  assertPortfolioAccess(user)
  const { mode, ...input } = await readJson(request, bodySchema)
  return NextResponse.json(await changeValues(db, user, z.string().uuid().parse(params.id), input, mode, ip))
})
