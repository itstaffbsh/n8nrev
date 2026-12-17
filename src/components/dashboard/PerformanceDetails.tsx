import type { ReactNode } from 'react'
import { DataTable } from '@/components/ui/DataTable'
import type { KpiKey, KpiValue, PerformanceDetailsData, TrendPoint } from '@/lib/dashboard/types'
import { formatCurrencyCompact, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format'

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatNumber(Math.abs(v))}`
const signedRp = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatCurrencyCompact(Math.abs(v))}`
const tone = (v: number | null) => (v === null || v === 0 ? 'text-ink-muted' : v > 0 ? 'text-good' : 'text-bad')

const FORMAT: Partial<Record<KpiKey, (v: number | null) => string>> = {
  rns: (v) => formatNumber(v),
  revenue: formatCurrencyCompact,
  adr: formatCurrencyCompact,
  occupancy: (v) => formatPercent(v, 2),
  revpar: formatCurrencyCompact,
  cancellationRate: (v) => formatPercent(v, 1),
}

/** "+21.7%" or "+3.1 pp", colored good/bad (for Cancellation, down is good). */
function Change({ kpi }: { kpi: KpiValue }) {
  if (kpi.change === null) return <span>no comparison</span>
  const rounded = Math.round(kpi.change * 10) / 10
  const good = kpi.higherIsBetter === null || rounded === 0 ? null : rounded > 0 === kpi.higherIsBetter
  const text = kpi.changeUnit === 'pp' ? `${rounded > 0 ? '+' : ''}${formatNumber(rounded, 1)} pp` : formatSignedPercent(rounded)
  return <span className={good === null ? 'text-ink-muted' : good ? 'text-good' : 'text-bad'}>{text}</span>
}

/** Label, big value and a caption: the card used by Performance Details and Forecast_New. */
export function MetricCard({ label, value, valueClass = 'text-ink', title, children }: { label: string; value: string; valueClass?: string; title?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-line bg-surface-2 p-4" title={title}>
      <p className="text-xs font-bold text-ink-muted">{label}</p>
      <p className={`whitespace-nowrap text-2xl tabular ${valueClass}`}>{value}</p>
      <div className="space-y-1 text-xs text-ink-muted">{children}</div>
    </div>
  )
}

/**
 * Short name for the comparison period, used after "vs": "STLY" (same time last year) when it is
 * the same dates one year earlier, otherwise "prev. period" (e.g. a month vs the month before).
 */
export function comparisonShortName(period: PerformanceDetailsData['period']): string | null {
  if (!period.comparisonStart || !period.comparisonEnd) return null
  const lastYear = (iso: string) => `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`
  return period.comparisonStart === lastYear(period.start) && period.comparisonEnd === lastYear(period.end) ? 'STLY' : 'prev. period'
}

/** One-paragraph summary at the top of the page, as in the artifact. */
export function PerformanceSummary({ data }: { data: PerformanceDetailsData }) {
  const revpar = data.kpis.find((k) => k.key === 'revpar')!
  const occ = data.kpis.find((k) => k.key === 'occupancy')!
  const short = comparisonShortName(data.period)
  const vs = short === 'STLY' ? 'same time last year' : data.period.comparisonLabel
  const p = data.pickupSummary
  const b = 'font-bold text-ink'

  return (
    <p className="max-w-[90ch] text-sm leading-relaxed text-ink-muted">
      <b className={b}>{data.period.label}</b> recorded RevPAR <b className={b}>{formatCurrencyCompact(revpar.value)}</b>
      {revpar.change !== null && (
        <>
          {' '}(<b className={tone(revpar.change)}>{formatSignedPercent(revpar.change)}</b> vs {vs})
        </>
      )}{' '}
      with occupancy <b className={b}>{formatPercent(occ.value, 2)}</b>. Today there is a pick-up of{' '}
      <b className={tone(p.roomNights1d)}>{signed(p.roomNights1d)}</b> room nights (<b className={tone(p.revenue1d)}>{signedRp(p.revenue1d)}</b>) compared with
      yesterday&apos;s on-the-books.
    </p>
  )
}

/** The artifact's metric cards: Total room … RevPAR, plus Cancellation and today's pick-up. */
export function PerformanceKpiGrid({ data }: { data: PerformanceDetailsData }) {
  const kpi = (key: KpiKey) => data.kpis.find((k) => k.key === key)!
  const short = comparisonShortName(data.period)
  const room = data.roomAvailable
  const roomChange = room.previous ? ((room.value - room.previous) / room.previous) * 100 : null
  const p = data.pickupSummary

  const kpiCard = (key: KpiKey, label: string, title: string) => {
    const k = kpi(key)
    const fmt = FORMAT[key]!
    return (
      <MetricCard key={key} label={label} value={fmt(k.value)} title={title}>
        <p>
          <Change kpi={k} />
          {short && k.previous !== null && ` vs ${short} ${fmt(k.previous)}`}
        </p>
      </MetricCard>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <MetricCard label="Total room" value={formatNumber(data.totalRooms)} title="Villas live in the period × days in the period">
        <p>Villas × days in the period</p>
      </MetricCard>
      <MetricCard label="Room available" value={formatNumber(room.value)} title="Bookable nights: nights each villa was live in the period, minus blocked and owner nights">
        <p>
          {roomChange === null ? 'no comparison' : <span className={tone(roomChange)}>{formatSignedPercent(roomChange)}</span>}
          {short && roomChange !== null && ` vs ${short}`}
        </p>
      </MetricCard>
      {kpiCard('rns', 'Room night sold', 'Nights stayed from confirmed reservations')}
      {kpiCard('revenue', 'Room revenue', 'Room revenue for nights stayed in the period, excluding taxes and fees')}
      {kpiCard('adr', 'ADR', 'Average Daily Rate = Revenue ÷ Room nights sold')}
      {kpiCard('occupancy', 'Occupancy', 'Room nights sold ÷ Room available')}
      {kpiCard('revpar', 'RevPAR', 'Revenue ÷ Room available')}
      {kpiCard('cancellationRate', 'Cancellation', 'Cancelled ÷ all reservations checking in during the period')}
      <MetricCard
        label="Pick-up today (vs yesterday)"
        value={signed(p.roomNights1d)}
        valueClass={tone(p.roomNights1d)}
        title="On-the-books today minus yesterday, for every stay from this month onward"
      >
        <p>
          <span className={tone(p.revenue1d)}>{signedRp(p.revenue1d)}</span> · 7 days: <span className={tone(p.roomNights7d)}>{signed(p.roomNights7d)}</span> RN
        </p>
        <p>All stay months from this month on</p>
      </MetricCard>
    </div>
  )
}

interface DetailRow {
  point: TrendPoint
  comparison: TrendPoint | undefined
}

const revparOf = (p: TrendPoint | undefined) => (p && p.bookableNights ? p.revenue / p.bookableNights : null)

/** Per-month (or per-day) detail, with the comparison period's matching bucket. */
export function PerformanceDetailTable({ trend, comparison }: { trend: TrendPoint[]; comparison: TrendPoint[] }) {
  const rows: DetailRow[] = trend.map((point, i) => ({ point, comparison: comparison[i] }))
  const hasComparison = comparison.length > 0

  return (
    <div className="max-h-[480px] overflow-y-auto">
      <DataTable
        caption="Performance detail by period"
        rows={rows}
        rowKey={(r) => r.point.key}
        columns={[
          { key: 'period', header: 'Period', render: (r) => <span title={r.point.partialNote ?? undefined}>{r.point.label}</span> },
          { key: 'avail', header: 'Room avail.', align: 'right', render: (r) => formatNumber(r.point.bookableNights) },
          { key: 'rns', header: 'RN sold', align: 'right', render: (r) => formatNumber(r.point.roomNights) },
          { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => formatCurrencyCompact(r.point.revenue) },
          { key: 'adr', header: 'ADR', align: 'right', render: (r) => formatCurrencyCompact(r.point.adr) },
          { key: 'occ', header: 'Occ', align: 'right', render: (r) => formatPercent(r.point.occupancy, 1) },
          { key: 'revpar', header: 'RevPAR', align: 'right', render: (r) => formatCurrencyCompact(revparOf(r.point)) },
          ...(hasComparison
            ? [
                { key: 'cmpOcc', header: 'Occ (comp.)', align: 'right' as const, render: (r: DetailRow) => formatPercent(r.comparison?.occupancy ?? null, 1) },
                {
                  key: 'cmpRevpar',
                  header: 'RevPAR vs comp.',
                  align: 'right' as const,
                  render: (r: DetailRow) => {
                    const cur = revparOf(r.point)
                    const prev = revparOf(r.comparison)
                    const change = cur !== null && prev ? ((cur - prev) / prev) * 100 : null
                    return <span className={tone(change)}>{formatSignedPercent(change)}</span>
                  },
                },
              ]
            : []),
        ]}
      />
    </div>
  )
}
