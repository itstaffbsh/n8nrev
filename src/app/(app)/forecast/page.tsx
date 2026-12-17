import type { Metadata } from 'next'
import Link from 'next/link'
import { GenerateButton } from '@/components/forecast/GenerateButton'
import { ForecastStatusBadge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { DataTable } from '@/components/ui/DataTable'
import { Notice } from '@/components/ui/Notice'
import { can } from '@/lib/auth/permissions'
import type { BacktestRow, ForecastSummary } from '@/lib/forecast/types'
import { MONTH_SHORT } from '@/lib/dates'
import { formatCompact, formatCurrencyCompact, formatDateTime, formatIsoDate, formatNumber, formatSignedPercent } from '@/lib/format'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getForecastOverview, listForecasts } from '@/server/forecast/service'

export const metadata: Metadata = { title: 'Forecast' }

const monthShort = (key: string) => `${MONTH_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`

function variance(actual: number | null, forecast: number | null) {
  if (actual === null || forecast === null || !actual) return null
  return ((forecast - actual) / actual) * 100
}

export default async function ForecastListPage() {
  const user = await requirePermission('forecast:view')
  if (user.areaAccess) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <Notice title="Forecasts cover all villas">Your account is limited to {user.areaAccess.join(', ')}, so portfolio forecasts are not available to you.</Notice>
      </div>
    )
  }

  const db = await getDb()
  const [forecasts, overview] = await Promise.all([listForecasts(db), getForecastOverview()])
  const hasNext = forecasts.some((f) => f.targetMonth === overview.nextMonth)
  const mape = overview.backtest.length
    ? overview.backtest.reduce((s, r) => s + Math.abs(r.revenueErrorPct), 0) / overview.backtest.length
    : null

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Monthly Forecast</h1>
          <p className="text-xs text-ink-muted">
            Data as of {formatIsoDate(overview.asOf)} · Next month to forecast: {overview.nextMonthLabel} ({overview.leadDays} days ahead)
          </p>
        </div>
        {!hasNext && can(user.role, 'forecast:edit') && <GenerateButton targetMonth={overview.nextMonth} monthLabel={overview.nextMonthLabel} />}
      </header>

      {!hasNext && !can(user.role, 'forecast:edit') && (
        <Notice>The {overview.nextMonthLabel} forecast has not been generated yet.</Notice>
      )}

      <Card title="Forecasts" subtitle="System forecast, current version, latest approved, and actual results">
        <DataTable<ForecastSummary>
          caption="Forecasts by month"
          rows={forecasts}
          rowKey={(f) => f.id}
          emptyText="No forecasts yet."
          columns={[
            { key: 'month', header: 'Month', render: (f) => <Link href={`/forecast/${f.id}`} className="font-bold text-accent hover:underline">{f.monthLabel}</Link> },
            { key: 'status', header: 'Status', render: (f) => <ForecastStatusBadge status={f.status} /> },
            { key: 'system', header: 'System (Rp)', align: 'right', render: (f) => formatCompact(f.systemRevenue) },
            { key: 'current', header: 'Current (Rp)', align: 'right', render: (f) => formatCompact(f.currentRevenue) },
            { key: 'approved', header: 'Approved (Rp)', align: 'right', render: (f) => (f.approvedRevenue === null ? <span className="text-ink-faint">not yet</span> : formatCompact(f.approvedRevenue)) },
            {
              key: 'actual',
              header: 'Actual (Rp)',
              align: 'right',
              render: (f) => (f.actualRevenue === null ? <span className="text-ink-faint">–</span> : `${formatCompact(f.actualRevenue)}${f.actualComplete ? '' : ' (to date)'}`),
            },
            {
              key: 'variance',
              header: 'Approved vs actual',
              align: 'right',
              render: (f) => (f.actualComplete ? formatSignedPercent(variance(f.actualRevenue, f.approvedRevenue)) : <span className="text-ink-faint">–</span>),
            },
            { key: 'activity', header: 'Activity', align: 'right', render: (f) => <span className="text-ink-muted">{f.revisionCount} {f.revisionCount === 1 ? 'revision' : 'revisions'} · {f.commentCount} {f.commentCount === 1 ? 'comment' : 'comments'}</span> },
            { key: 'updated', header: 'Last change', align: 'right', render: (f) => <span className="text-ink-muted">{formatDateTime(f.updatedAt)}</span> },
          ]}
        />
      </Card>

      <Card
        title="How accurate is the method?"
        subtitle={`The system method re-run for past months, ${overview.leadDays} days before each month started, using only bookings known at that time.`}
      >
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
            { key: 'fr', header: 'Forecast revenue', align: 'right', render: (r) => formatCurrencyCompact(r.forecastRevenue) },
            { key: 'ar', header: 'Actual revenue', align: 'right', render: (r) => formatCurrencyCompact(r.actualRevenue) },
            { key: 're', header: 'Error', align: 'right', render: (r) => formatSignedPercent(r.revenueErrorPct) },
            { key: 'fn', header: 'Forecast RNS', align: 'right', render: (r) => formatNumber(r.forecastRoomNights) },
            { key: 'an', header: 'Actual RNS', align: 'right', render: (r) => formatNumber(r.actualRoomNights) },
            { key: 'ne', header: 'Error', align: 'right', render: (r) => formatSignedPercent(r.roomNightsErrorPct) },
          ]}
        />
      </Card>
    </div>
  )
}
