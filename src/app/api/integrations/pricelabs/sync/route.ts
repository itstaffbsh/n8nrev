import { NextResponse } from 'next/server'
import { withApi } from '@/server/api'
import { runPriceLabsSync } from '@/server/integrations/pricelabs/sync'

/** Run a sync now (Super Admin). */
export const POST = withApi({ permission: 'integrations:manage', rateLimitPerMinute: 3 }, async ({ db, user, ip }) =>
  NextResponse.json(await runPriceLabsSync(db, { trigger: 'manual', actor: user, ip })),
)
