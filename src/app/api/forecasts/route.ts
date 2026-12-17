import { NextResponse } from 'next/server'
import { generateSchema } from '@/lib/forecast/schemas'
import { readJson, withApi } from '@/server/api'
import { assertPortfolioAccess, generateForecast, getForecastOverview, listForecasts } from '@/server/forecast/service'

export const GET = withApi({ permission: 'forecast:view' }, async ({ db, user }) => {
  assertPortfolioAccess(user)
  const [forecasts, overview] = await Promise.all([listForecasts(db), getForecastOverview()])
  return NextResponse.json({ forecasts, ...overview })
})

export const POST = withApi({ permission: 'forecast:edit', rateLimitPerMinute: 10 }, async ({ request, db, user, ip }) => {
  assertPortfolioAccess(user)
  const { targetMonth } = await readJson(request, generateSchema)
  return NextResponse.json(await generateForecast(db, user, targetMonth, ip), { status: 201 })
})
