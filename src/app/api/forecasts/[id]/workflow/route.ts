import { NextResponse } from 'next/server'
import { z } from 'zod'
import { workflowActionSchema } from '@/lib/forecast/schemas'
import { readJson, withApi } from '@/server/api'
import { applyWorkflowAction, assertPortfolioAccess } from '@/server/forecast/service'

/** Submit for review, approve, or return to draft. Role checks per action happen in the service. */
export const POST = withApi<{ id: string }>({ permission: 'forecast:edit', rateLimitPerMinute: 20 }, async ({ request, db, user, params, ip }) => {
  assertPortfolioAccess(user)
  const input = await readJson(request, workflowActionSchema)
  return NextResponse.json(await applyWorkflowAction(db, user, z.string().uuid().parse(params.id), input, ip))
})
