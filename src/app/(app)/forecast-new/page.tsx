import type { Metadata } from 'next'
import Link from 'next/link'
import { OutlookChart } from '@/components/charts/OutlookChart'
import { GenerateButton } from '@/components/forecast/GenerateButton'
import { OfficialPanel, OutlookBreakdown, OutlookKpis, OutlookSummary, OutlookTable, monthHref } from '@/components/forecast/ForecastOverview'
import { ForecastStatusBadge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { DataTable } from '@/components/ui/DataTable'
import { Notice } from '@/components/ui/Notice'
import { can } from '@/lib/auth/permissions'
import { MONTH_SHORT } from '@/lib/dates'
import type { BacktestRow, ForecastSummary } from '@/lib/forecast/types'
import { formatCompact, formatCurrencyCompact, formatDateTime, formatIsoDate, formatNumber, formatSignedPercent } from '@/lib/format'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getForecastDetail, getForecastOutlook, getForecastOverview, listForecasts, listOfficialForecasts } from '@/server/forecast/service'

export const metadata: Metadata = { title: 'Forecast_New' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const monthShort = (key: string) => `${MONTH_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`
const variance = (actual: number | null, forecast: number | null) => (actual === null || forecast === null || !actual ? null : ((forecast - actual) / actual) * 100)

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-accent-strong/60 text-xs text-accent">{n}</span>
      <div>
        <p className="text-sm font-bold">{title}</p>
        <p className="text-xs text-ink-muted">{children}</p>
      </div>
    </li>
  )
}

export default async function ForecastNewPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission('forecast:view')
  if (user.areaAccess) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <Notice title="Forecasts cover all villas">Your account is limited to {user.areaAccess.join(', ')}, so portfolio forecasts are not available to you.</Notice>
      </div>
    )
  }

  const db = await getDb()
  const [outlook, overview, forecasts, official] = await Promise.all([getForecastOutlook(), getForecastOverview(), listForecasts(db), listOfficialForecasts(db)])
  const canEdit = can(user.role, 'forecast:edit')

  // Selected month: ?month=YYYY-MM inside the 12-month window; otherwise the next month to forecast.
  const raw = (await searchParams).month
  const requested = typeof raw === 'string' && /^\d{4}-\d{2}$/.test(raw) ? `${raw}-01` : null
  const selected =
    outlook.months.find((m) => m.monthStart === requested) ?? outlook.months.find((m) => m.monthStart === overview.nextMonth) ?? outlook.months[0]!
  const selectedOfficial = official.find((o) => o.targetMonth === selected.monthStart)
  const detail = selectedOfficial ? await getForecastDetail(db, user, selectedOfficial.id) : null

  const hasNext = forecasts.some((f) => f.targetMonth === overview.nextMonth)
  const inWindow = new Set(outlook.months.map((m) => m.monthStart))
  const mape = overview.backtest.length ? overview.backtest.reduce((s, r) => s + Math.abs(r.revenueErrorPct), 0) / overview.backtest.length : null

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Forecast</h1>
          <p className="text-xs text-ink-muted">
            12-month outlook and official monthly forecasts · Data as of {formatIsoDate(overview.asOf)} (dummy data) · Next month to forecast:{' '}
            <Link href={monthHref(overview.nextMonth)} scroll={false} className="text-accent hover:underline">{overview.nextMonthLabel}</Link>
          </p>
        </div>
        {!hasNext && canEdit && <GenerateButton targetMonth={overview.nextMonth} monthLabel={overview.nextMonthLabel} stayOnPage />}
      </header>

      <ol className="grid gap-3 rounded-xl border border-line bg-surface p-4 md:grid-cols-3">
        <Step n={1} title="See where the year is heading">The outlook below projects every month from what is on the books, last year&apos;s pick-up and seasonality.</Step>
        <Step n={2} title="Pick a month">Click a bar or a month in the table to see how its number was built and how it compares with the official forecast.</Step>
        <Step n={3} title="Agree the official number">Generate, adjust, submit and approve the month&apos;s official forecast right in the month panel.</Step>
      </ol>

      <OutlookSummary outlook={outlook} />
      <OutlookKpis outlook={outlook} />

      <Card title="Forecast goal per month · next 12 months" subtitle="On the books + expected pick-up = forecast. The whisker is the goal range; the dot is last year's actual.">
        <OutlookChart months={outlook.months} official={official} selected={selected.monthStart} />
      </Card>

      <section id="month" className="scroll-mt-4 rounded-2xl border border-accent-strong/70 bg-surface p-5">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">
              {selected.label}
              {selected.inProgress && <span className="ml-2 text-xs font-normal text-ink-muted">in progress</span>}
            </h2>
            <p className="text-xs text-ink-muted">The outlook&apos;s working for this month, next to its official forecast.</p>
          </div>
          <nav aria-label="Choose month" className="flex flex-wrap gap-1">
            {outlook.months.map((m) => {
              const o = official.find((x) => x.targetMonth === m.monthStart)
              const active = m.monthStart === selected.monthStart
              return (
                <Link
                  key={m.monthStart}
                  href={monthHref(m.monthStart)}
                  scroll={false}
                  aria-current={active ? 'true' : undefined}
                  title={o ? `Official forecast: ${o.versionLabel}` : 'No official forecast'}
                  className={`rounded-md border px-2 py-1 text-xs ${active ? 'border-accent bg-accent-strong/20 font-bold text-accent' : 'border-line text-ink-muted hover:border-line-strong hover:text-ink'}`}
                >
                  {m.label.replace(/ \d{2}(\d{2})$/, " '$1")}
                  {o && <span aria-hidden className="ml-1 text-[#e76624]">◆</span>}
                </Link>
              )
            })}
          </nav>
        </header>
        <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <div>
            <h3 className="mb-2 text-sm font-bold">12-month outlook</h3>
            <OutlookBreakdown m={selected} />
          </div>
          <div className="xl:border-l xl:border-line xl:pl-6">
            <h3 className="mb-2 text-sm font-bold">Official forecast</h3>
            <OfficialPanel month={selected} detail={detail} canGenerate={canEdit} nextMonth={overview.nextMonth} />
          </div>
        </div>
      </section>

      <Card title="Forecast detail · 12 months" subtitle="Pace, pick-up and seasonality behind each month. Click a month to open it above.">
        <OutlookTable months={outlook.months} official={official} selected={selected.monthStart} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Official forecasts" subtitle="Every month's system forecast, current version, latest approved and actual result">
          <DataTable<ForecastSummary>
            caption="Official forecasts by month"
            rows={forecasts}
            rowKey={(f) => f.id}
            emptyText="No forecasts yet."
            columns={[
              {
                key: 'month',
                header: 'Month',
                render: (f) => (
                  <Link href={inWindow.has(f.targetMonth) ? monthHref(f.targetMonth) : `/forecast/${f.id}`} scroll={false} className="font-bold text-accent hover:underline">
                    {f.monthLabel}
                  </Link>
                ),
              },
              { key: 'status', header: 'Status', render: (f) => <ForecastStatusBadge status={f.status} /> },
              { key: 'system', header: 'System', align: 'right', render: (f) => formatCompact(f.systemRevenue) },
              { key: 'current', header: 'Current', align: 'right', render: (f) => formatCompact(f.currentRevenue) },
              { key: 'approved', header: 'Approved', align: 'right', render: (f) => (f.approvedRevenue === null ? <span className="text-ink-faint">not yet</span> : formatCompact(f.approvedRevenue)) },
              {
                key: 'actual',
                header: 'Actual',
                align: 'right',
                render: (f) => (f.actualRevenue === null ? <span className="text-ink-faint">–</span> : `${formatCompact(f.actualRevenue)}${f.actualComplete ? '' : ' (to date)'}`),
              },
              { key: 'variance', header: 'Approved vs actual', align: 'right', render: (f) => (f.actualComplete ? formatSignedPercent(variance(f.actualRevenue, f.approvedRevenue)) : <span className="text-ink-faint">–</span>) },
              { key: 'updated', header: 'Last change', align: 'right', render: (f) => <span className="text-ink-muted">{formatDateTime(f.updatedAt)}</span> },
            ]}
          />
          <p className="mt-2 text-xs text-ink-faint">Revenue in Rp. Months in the 12-month window open in the month panel; older months open their full forecast page.</p>
        </Card>

        <Card title="How accurate is the official method?" subtitle={`Re-run for past months ${overview.leadDays} days before each month started, using only bookings known then.`}>
          {mape !== null && (
            <p className="mb-3 text-sm">
              Average revenue error: <span className="font-bold tabular">{formatNumber(mape, 1)}%</span>
              <span className="text-ink-muted"> over the last {overview.backtest.length} months</span>
            </p>
          )}
          <DataTable<BacktestRow>
            caption="Forecast accuracy backtest"
            rows={overview.backtest}
            rowKey={(r) => r.month}
            columns={[
              { key: 'month', header: 'Month', render: (r) => monthShort(r.month) },
              { key: 'fr', header: 'Forecast', align: 'right', render: (r) => formatCurrencyCompact(r.forecastRevenue) },
              { key: 'ar', header: 'Actual', align: 'right', render: (r) => formatCurrencyCompact(r.actualRevenue) },
              { key: 're', header: 'Error', align: 'right', render: (r) => formatSignedPercent(r.revenueErrorPct) },
              { key: 'ne', header: 'RN error', align: 'right', render: (r) => formatSignedPercent(r.roomNightsErrorPct) },
            ]}
          />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <details className="rounded-xl border border-line bg-surface p-4 text-xs leading-relaxed text-ink-muted">
          <summary className="cursor-pointer text-sm font-bold text-ink">How the 12-month outlook is calculated</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li><b className="text-ink">Last year&apos;s remaining pick-up</b> = last year&apos;s final room nights − what was on the books at the same date last year (STLY): how much still came in from this point on.</li>
            <li>That amount × a blend of three factors, each capped 0.8–1.25: <b className="text-ink">pace</b> (OTB ÷ STLY, 40%), <b className="text-ink">pick-up trend</b> (last 28 days ÷ the same 28 days last year, 30%) and <b className="text-ink">market demand</b> (30%; neutral until market data is connected).</li>
            <li><b className="text-ink">Seasonality</b>: the month&apos;s average occupancy over the last 2 years, scaled to this year&apos;s level (×{formatNumber(outlook.level, 2)} so far). Its weight grows from 15% to 60% for months further ahead, because their bookings are still thin.</li>
            <li><b className="text-ink">Forecast room nights</b> = mix of both, at least what is on the books and at most 97% of room available. ADR of the rest = last year&apos;s ADR × this year&apos;s ADR growth ({formatSignedPercent(outlook.adrYoY * 100)}).</li>
            <li><b className="text-ink">Goal range</b> = on the books + remaining pick-up × 85% (low) to 115% (high).</li>
          </ol>
          <p className="mt-2">These weights are a starting point: compare the outlook with actuals each month and tune them.</p>
        </details>
        <details className="rounded-xl border border-line bg-surface p-4 text-xs leading-relaxed text-ink-muted">
          <summary className="cursor-pointer text-sm font-bold text-ink">How the official monthly forecast works</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Made one month ahead. The system forecast (pick-up × seasonal baseline) is revision 1 and never changes; its full working is on each forecast&apos;s page.</li>
            <li>Analysts adjust a draft (with a reason) and submit it; an admin approves it or returns it with a note. You cannot approve your own submission.</li>
            <li>After approval, an admin can override; every version stays in the history. The chart&apos;s diamond shows the latest approved version, or the current one until it is approved.</li>
            <li>Use the outlook as a cross-check: a gap of 5% or more between the two is worth a look before approving.</li>
          </ul>
        </details>
      </div>
    </div>
  )
}
