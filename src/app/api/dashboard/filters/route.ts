import { NextResponse } from 'next/server'
import { withApi } from '@/server/api'
import { getFilterOptions } from '@/server/dashboard/dashboard-service'

/** GET /api/dashboard/filters - available values for every dashboard filter (within the user's areas). */
export const GET = withApi({ permission: 'dashboard:view' }, async ({ user }) =>
  NextResponse.json(await getFilterOptions({ areaAccess: user.areaAccess })),
)
