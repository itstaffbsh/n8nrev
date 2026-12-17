import { NextResponse } from 'next/server'
import { withApi } from '@/server/api'
import { listSyncRuns, getPriceLabsClient } from '@/server/integrations/pricelabs/sync'

/** Integration status and recent sync history. */
export const GET = withApi({ permission: 'integrations:view' }, async ({ db }) =>
  NextResponse.json({ mode: getPriceLabsClient().mode, runs: await listSyncRuns(db) }),
)
