import { NextResponse } from 'next/server'
import { parseDashboardFilters } from '@/lib/dashboard/filters'
import { ApiError, withApi } from '@/server/api'
import { getDashboardData } from '@/server/dashboard/dashboard-service'
import { PeriodError } from '@/server/dashboard/period'

/**
 * GET /api/dashboard?year=2026&month=3&city=Badung...
 * KPIs, trends, mixes and rankings for the given filters, limited to the user's areas.
 */
export const GET = withApi({ permission: 'dashboard:view', rateLimitPerMinute: 120 }, async ({ request, user }) => {
  const parsed = parseDashboardFilters(Object.fromEntries(request.nextUrl.searchParams))
  if (!parsed.ok) throw new ApiError(400, 'Invalid filters', parsed.errors)
  try {
    return NextResponse.json(await getDashboardData(parsed.filters, { areaAccess: user.areaAccess }))
  } catch (error) {
    if (error instanceof PeriodError) throw new ApiError(422, error.message)
    throw error
  }
})
