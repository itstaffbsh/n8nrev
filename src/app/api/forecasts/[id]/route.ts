import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ApiError, withApi } from '@/server/api'
import { assertPortfolioAccess, getForecastDetail } from '@/server/forecast/service'

export const GET = withApi<{ id: string }>({ permission: 'forecast:view' }, async ({ db, user, params }) => {
  assertPortfolioAccess(user)
  const forecast = await getForecastDetail(db, user, z.string().uuid().parse(params.id))
  if (!forecast) throw new ApiError(404, 'Forecast not found')
  return NextResponse.json({ forecast })
})
