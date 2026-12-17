import type { Metadata } from 'next'
import { DonutChart } from '@/components/charts/DonutChart'
import { TrendChart } from '@/components/charts/TrendChart'
import { DimensionFilters, PeriodFilters } from '@/components/dashboard/DashboardFilters'
import { DataSourceNote, comparisonText, dataSourceLabel } from '@/components/dashboard/DataSourceNote'
import { SourceTable, TopVillasTable } from '@/components/dashboard/DashboardTables'
import { FilterProvider, PendingArea } from '@/components/dashboard/FilterContext'
import { KpiPanel } from '@/components/dashboard/KpiPanel'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { parseDashboardFilters, pickFilterParams } from '@/lib/dashboard/filters'
import type { DashboardData, KpiKey } from '@/lib/dashboard/types'
import { formatIsoDate } from '@/lib/format'
import { getDashboardData, getFilterOptions } from '@/server/dashboard/dashboard-service'
import { PeriodError } from '@/server/dashboard/period'
import { requirePermission } from '@/server/auth/session'

export const metadata: Metadata = { title: 'Dashboard' }

/** Shown on the Performance Details page only. */
const DETAIL_ONLY_KPIS = new Set<KpiKey>(['revpar', 'cancellationRate'])

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission('dashboard:view')
  const scope = { areaAccess: user.areaAccess }
  // The Dashboard has no Villa filter, so a villa in the link is ignored rather than applied unseen.
  const params = { ...(await searchParams), villa: undefined }
  const parsed = parseDashboardFilters(params)
  const options = await getFilterOptions(scope, parsed.ok ? parsed.filters : {})

  let data: DashboardData | null = null
  let periodError: string | null = null
  try {
    data = await getDashboardData(parsed.ok ? parsed.filters : {}, scope)
  } catch (error) {
    if (!(error instanceof PeriodError)) throw error
    periodError = error.message
  }

  const trendSubtitle = data ? (data.period.granularity === 'day' ? 'Daily' : 'Monthly') : undefined
  const partialHint = data?.trend.some((t) => t.partialNote) ? ' · * partial month' : ''

  return (
    <FilterProvider values={parsed.ok ? pickFilterParams(params) : {}} options={options}>
      <div className="mx-auto max-w-[1400px] space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Villa Performance</h1>
            <p className="text-xs text-ink-muted">
              {data ? (
                <>
                  {data.period.label} · {comparisonText(data.dataSource, data.period.comparisonLabel)} · {data.villaCount} villas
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

        {/* KPI panel + filters, as in the reference layout */}
        <section className="grid gap-6 rounded-2xl border border-accent-strong/70 bg-surface p-5 lg:grid-cols-[1fr_340px]">
          {/* Centered vertically: the filter column next to it is taller. */}
          <PendingArea className="flex flex-col justify-center">
            {data ? (
              <KpiPanel kpis={data.kpis.filter((k) => !DETAIL_ONLY_KPIS.has(k.key))} comparisonLabel={data.period.comparisonLabel ?? ''} />
            ) : (
              <Notice tone="info" title="Nothing to show for this period">{periodError}</Notice>
            )}
          </PendingArea>
          <DimensionFilters showVilla={false} />
        </section>

        {data && (
          <PendingArea>
            <hr className="mb-5 border-line-strong" />
            <div className="grid gap-5 lg:grid-cols-3">
              <Card title="Country Distribution" subtitle="Guest country, by reservations">
                <DonutChart data={data.countries} />
              </Card>
              <Card title="Total Revenue" subtitle={`${trendSubtitle} room revenue (Rp)${partialHint}`}>
                <TrendChart data={data.trend} metric="revenue" />
              </Card>
              <Card title="Top 5 Villas by Revenue">
                <TopVillasTable rows={data.topVillasByRevenue} valueHeader="Revenue (Rp)" />
              </Card>

              <Card title="Source Distribution" subtitle="Reservations by booking source">
                <SourceTable rows={data.sources} />
              </Card>
              <Card title="Room Nights" subtitle={`${trendSubtitle} room nights sold${partialHint}`}>
                <TrendChart data={data.trend} metric="roomNights" />
              </Card>
              <Card title="Top 5 Villas by Room Nights">
                <TopVillasTable rows={data.topVillasByRoomNights} valueHeader="RNS" />
              </Card>
            </div>
          </PendingArea>
        )}
      </div>
    </FilterProvider>
  )
}
