import type { Metadata } from 'next'
import { AreaRevenueChart } from '@/components/charts/AreaRevenueChart'
import { PeriodComparisonChart } from '@/components/charts/PeriodComparisonChart'
import { PickupChart } from '@/components/charts/PickupChart'
import { TrendChart } from '@/components/charts/TrendChart'
import { DimensionFilters, PeriodFilters } from '@/components/dashboard/DashboardFilters'
import { DataSourceNote, comparisonText, dataSourceLabel } from '@/components/dashboard/DataSourceNote'
import { FilterProvider, PendingArea } from '@/components/dashboard/FilterContext'
import { PerformanceDetailTable, PerformanceKpiGrid, PerformanceSummary } from '@/components/dashboard/PerformanceDetails'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { parseDashboardFilters, pickFilterParams } from '@/lib/dashboard/filters'
import type { PerformanceDetailsData } from '@/lib/dashboard/types'
import { formatIsoDate } from '@/lib/format'
import { getFilterOptions, getPerformanceDetails } from '@/server/dashboard/dashboard-service'
import { PeriodError } from '@/server/dashboard/period'
import { requirePermission } from '@/server/auth/session'

export const metadata: Metadata = { title: 'Performance Details' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default async function PerformanceDetailsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission('dashboard:view')
  const scope = { areaAccess: user.areaAccess }
  const params = await searchParams
  const parsed = parseDashboardFilters(params)
  const options = await getFilterOptions(scope, parsed.ok ? parsed.filters : {})

  let data: PerformanceDetailsData | null = null
  let periodError: string | null = null
  try {
    data = await getPerformanceDetails(parsed.ok ? parsed.filters : {}, scope)
  } catch (error) {
    if (!(error instanceof PeriodError)) throw error
    periodError = error.message
  }

  const unit = data ? (data.period.granularity === 'day' ? 'Daily' : 'Monthly') : undefined
  const partialHint = data?.trend.some((t) => t.partialNote) ? ' · * partial month' : ''
  const comparisonLabel = data?.period.comparisonLabel ?? null

  return (
    <FilterProvider values={parsed.ok ? pickFilterParams(params) : {}} options={options}>
      <div className="mx-auto max-w-[1400px] space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Performance Details</h1>
            <p className="text-xs text-ink-muted">
              {data ? (
                <>
                  {data.period.label} · {comparisonText(data.dataSource, comparisonLabel)} · {data.villaCount} villas
                </>
              ) : (
                'No period selected'
              )}
              {' · '}Data as of {formatIsoDate(options.maxDate)} ({dataSourceLabel(data?.dataSource)})
              {user.areaAccess && ` · Your access: ${user.areaAccess.join(', ')}`}
            </p>
          </div>
          <PeriodFilters />
        </header>

        {!parsed.ok && (
          <Notice tone="warning" title="Some filters in the link were invalid and have been ignored">
            {parsed.errors.join('; ')}
          </Notice>
        )}
        <DataSourceNote source={data?.dataSource} />

        {data && (
          <PendingArea>
            <PerformanceSummary data={data} />
          </PendingArea>
        )}

        <section className="grid gap-6 rounded-2xl border border-accent-strong/70 bg-surface p-5 lg:grid-cols-[1fr_340px]">
          <PendingArea className="flex flex-col justify-center">
            {data ? <PerformanceKpiGrid data={data} /> : <Notice tone="info" title="Nothing to show for this period">{periodError}</Notice>}
          </PendingArea>
          <DimensionFilters />
        </section>

        {data && (
          <PendingArea className="space-y-5">
            <Card
              title={`${unit} performance vs comparison period`}
              subtitle={`Selected period${comparisonLabel ? ` vs ${comparisonLabel}` : ''}, matched ${data.period.granularity} by ${data.period.granularity}${partialHint}`}
            >
              <PeriodComparisonChart current={data.trend} comparison={data.comparisonTrend} comparisonLabel={comparisonLabel} />
            </Card>

            <Card
              title="Daily pick-up · last 30 days"
              subtitle="Net room nights added to the books each day (new bookings − cancellations), for stays in the selected period"
            >
              <PickupChart data={data.pickupDaily} />
            </Card>

            <Card title={`${unit} detail`} subtitle={`Stay metrics per ${data.period.granularity}${comparisonLabel ? `, with the matching ${data.period.granularity} of ${comparisonLabel}` : ''}${partialHint}`}>
              <PerformanceDetailTable trend={data.trend} comparison={data.comparisonTrend} />
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card title="Occupancy" subtitle={`${unit} occupancy (%)${partialHint}`}>
                <TrendChart data={data.trend} metric="occupancy" variant="area" />
              </Card>
              <Card title="Revenue by Area" subtitle="Room revenue (Rp)">
                <AreaRevenueChart data={data.revenueByArea} />
              </Card>
            </div>

            <details className="rounded-xl border border-line bg-surface p-4 text-xs leading-relaxed text-ink-muted">
              <summary className="cursor-pointer text-sm font-bold text-ink">Metric definitions</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li><b className="text-ink">Total room</b> = villas live at any point in the period × days in the period. <b className="text-ink">Room available</b> = bookable nights: nights each villa was live, minus nights its calendar was blocked (manual blocks, owner stays and other blocks), as in Guesty&apos;s occupancy rule.</li>
                <li><b className="text-ink">RN sold</b> = nights stayed from confirmed reservations. <b className="text-ink">Revenue</b> = room revenue for those nights, excluding taxes and fees.</li>
                <li><b className="text-ink">ADR</b> = revenue ÷ RN sold. <b className="text-ink">Occupancy</b> = RN sold ÷ room available (booked days ÷ bookable days). <b className="text-ink">RevPAR</b> = revenue ÷ room available.</li>
                <li><b className="text-ink">Cancellation</b> = cancelled ÷ all reservations checking in during the period.</li>
                <li><b className="text-ink">Comparison period</b> = the previous equivalent period: the same dates last year for a year (shown as STLY, same time last year), the previous month for a month, the same number of days before for a custom range (shown as prev. period).</li>
                <li><b className="text-ink">Pick-up</b> = on-the-books today − on-the-books on an earlier day, so it goes negative when cancellations outnumber new bookings. Rebuilt from each reservation&apos;s booking and cancellation dates.</li>
              </ul>
            </details>
          </PendingArea>
        )}
      </div>
    </FilterProvider>
  )
}
