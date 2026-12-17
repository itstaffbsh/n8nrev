import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, clientIp, errorResponse } from '@/server/api'
import { serverConfig } from '@/server/config'
import { getDb } from '@/server/db/client'
import { runPriceLabsSync } from '@/server/integrations/pricelabs/sync'

/**
 * POST /api/integrations/pricelabs/scheduled
 * For a scheduler (cron, Cloud Scheduler, GitHub Actions...). Not session based: it requires
 * "Authorization: Bearer <CRON_SECRET>". Disabled when CRON_SECRET is not set.
 */
export async function POST(request: NextRequest) {
  try {
    const secret = serverConfig.CRON_SECRET
    if (!secret) throw new ApiError(404, 'Not found')
    const given = Buffer.from(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '')
    const expected = Buffer.from(secret)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new ApiError(401, 'Unauthorized')
    const summary = await runPriceLabsSync(await getDb(), { trigger: 'scheduled', actor: null, ip: clientIp(request) })
    return NextResponse.json(summary)
  } catch (error) {
    return errorResponse(error)
  }
}
