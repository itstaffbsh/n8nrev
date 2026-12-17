import Link from 'next/link'
import type { ReactNode } from 'react'
import { MetricCard } from '@/components/dashboard/PerformanceDetails'
import { ForecastStatusBadge } from '@/components/ui/Badge'
import type { ForecastDetail, ForecastOutlook, OfficialForecast, OutlookMonth } from '@/lib/forecast/types'
import { formatCurrencyCompact, formatIsoDate, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format'
import { ForecastActions } from './ForecastActions'
import { GenerateButton } from './GenerateButton'

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatNumber(Math.abs(v))}`
const times = (v: number | null) => (v === null ? '–' : `×${formatNumber(v, 2)}`)
const tone = (v: number | null) => (v === null || Math.abs(v) < 0.05 ? 'text-ink-muted' : v > 0 ? 'text-good' : 'text-bad')
const pctChange = (a: number | null, b: number | null) => (a === null || b === null || !b ? null : (a / b - 1) * 100)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const B = ({ children, className = 'text-ink' }: { children: ReactNode; className?: string }) => <b className={`font-bold ${className}`}>{children}</b>

/** "?month=2027-01" link that keeps the page and jumps to the month panel. */
export const monthHref = (monthStart: string) => `/forecast-new?month=${monthStart.slice(0, 7)}#month`

// ---------------------------------------------------------------- summary & KPIs

export function OutlookSummary({ outlook }: { outlook: ForecastOutlook }) {
  const t = outlook.totals
  const first = outlook.months[0]!
  const last = outlook.months.at(-1)!
  return (
    <p className="max-w-[95ch] text-sm leading-relaxed text-ink-muted">
      Forecast for the next 12 months ({first.label} – {last.label}): <B>{formatNumber(t.forecastRoomNights)}</B> room nights and revenue{' '}
      <B>{formatCurrencyCompact(t.forecastRevenue)}</B>
      {t.revenueChange !== null && (
        <>
          {' '}(<B className={tone(t.revenueChange)}>{formatSignedPercent(t.revenueChange)}</B> vs actual for the same months last year)
        </>
      )}
      , occupancy <B>{formatPercent(t.forecastOccupancy, 1)}</B>. So far <B>{formatPercent(t.otbShare, 1)}</B> of the forecast room nights are already on the books.
    </p>
  )
}

export function OutlookKpis({ outlook }: { outlook: ForecastOutlook }) {
  const t = outlook.totals
  const ly = (v: string) => <p>Last year {v}</p>
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <MetricCard label="Forecast room nights" value={formatNumber(t.forecastRoomNights)} title="Sum of the 12 monthly forecasts">
        {ly(formatNumber(t.lyRoomNights))}
      </MetricCard>
      <MetricCard label="Forecast revenue" value={formatCurrencyCompact(t.forecastRevenue)} title="Room revenue, excluding taxes and fees">
        <p>
          <span className={tone(t.revenueChange)}>{formatSignedPercent(t.revenueChange)}</span> vs last year
        </p>
      </MetricCard>
      <MetricCard label="Forecast occupancy" value={formatPercent(t.forecastOccupancy, 1)} title="Forecast room nights ÷ room available">
        {ly(formatPercent(t.lyOccupancy, 1))}
      </MetricCard>
      <MetricCard label="Forecast ADR" value={formatCurrencyCompact(t.forecastAdr)} title="Forecast revenue ÷ forecast room nights">
        {ly(formatCurrencyCompact(t.lyAdr))}
      </MetricCard>
      <MetricCard label="Forecast RevPAR" value={formatCurrencyCompact(t.forecastRevpar)} title="Forecast revenue ÷ room available">
        {ly(formatCurrencyCompact(t.lyRevpar))}
      </MetricCard>
      <MetricCard label="Already on the books" value={formatNumber(t.otbRoomNights)} title="Room nights booked today for these 12 months">
        <p>{formatPercent(t.otbShare, 1)} of forecast room nights</p>
      </MetricCard>
    </div>
  )
}

// ---------------------------------------------------------------- 12-month table

export function OutlookTable({ months, official, selected }: { months: OutlookMonth[]; official: OfficialForecast[]; selected: string }) {
  const officialBy = new Map(official.map((o) => [o.targetMonth, o]))
  const head = (label: string, title?: string, left = false) => (
    <th scope="col" title={title} className={`px-2 py-1.5 font-bold ${left ? 'text-left' : 'text-right'}`}>
      {label}
    </th>
  )
  return (
    <div className="overflow-x-auto rounded-lg border border-accent-strong/70">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Forecast detail for the next 12 months</caption>
        <thead>
          <tr className="whitespace-nowrap bg-accent-strong text-black">
            {head('Month', undefined, true)}
            {head('Room avail.')}
            {head('OTB RN', 'Room nights on the books today')}
            {head('STLY RN', 'On the books at the same date last year')}
            {head('Pace', 'OTB ÷ STLY')}
            {head('Pick-up 28d', 'Room nights added in the last 28 days')}
            {head('LY 28d', 'Same 28 days last year')}
            {head('Season', 'Seasonality index: this month’s usual occupancy vs the yearly average')}
            {head('Forecast RN')}
            {head('Occ')}
            {head('ADR')}
            {head('Revenue')}
            {head('RevPAR')}
            {head('Goal range RN', 'Low – high')}
            {head('LY RN', 'Last year actual')}
            {head('Official', 'Official monthly forecast (workflow)', true)}
          </tr>
        </thead>
        <tbody>
          {months.map((m) => {
            const o = officialBy.get(m.monthStart)
            const isSelected = m.monthStart === selected
            return (
              <tr key={m.monthStart} className={`whitespace-nowrap border-t border-line ${isSelected ? 'bg-accent-strong/10' : 'hover:bg-surface-2'}`} aria-current={isSelected ? 'true' : undefined}>
                <td className="px-2 py-1.5">
                  <Link href={monthHref(m.monthStart)} scroll={false} className="font-bold text-accent hover:underline">
                    {m.label}
                  </Link>
                  {m.inProgress && <span className="ml-1 text-[10px] text-ink-faint">in progress</span>}
                </td>
                <td className="px-2 py-1.5 text-right tabular">{formatNumber(m.roomAvailable)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatNumber(m.otbRoomNights)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatNumber(m.stlyRoomNights)}</td>
                <td className={`px-2 py-1.5 text-right tabular ${m.pace === null ? '' : tone(m.pace - 1)}`}>{m.pace === null ? '–' : formatPercent(m.pace * 100, 0)}</td>
                <td className={`px-2 py-1.5 text-right tabular ${tone(m.pickup28 - m.lyPickup28)}`}>{signed(m.pickup28)}</td>
                <td className="px-2 py-1.5 text-right tabular text-ink-muted">{signed(m.lyPickup28)}</td>
                <td className="px-2 py-1.5 text-right tabular">{m.seasonIndex === null ? '–' : formatNumber(m.seasonIndex, 2)}</td>
                <td className="px-2 py-1.5 text-right font-bold tabular">{formatNumber(m.forecastRoomNights)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatPercent(m.forecastOccupancy, 1)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatCurrencyCompact(m.forecastAdr)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatCurrencyCompact(m.forecastRevenue)}</td>
                <td className="px-2 py-1.5 text-right tabular">{formatCurrencyCompact(m.forecastRevpar)}</td>
                <td className="px-2 py-1.5 text-right tabular text-ink-muted">
                  {formatNumber(m.goalLowRoomNights)} – {formatNumber(m.goalHighRoomNights)}
                </td>
                <td className="px-2 py-1.5 text-right tabular">{formatNumber(m.lyRoomNights)}</td>
                <td className="px-2 py-1.5">
                  {o ? (
                    <Link href={monthHref(m.monthStart)} scroll={false} title={`${o.versionLabel}: ${formatCurrencyCompact(o.values.revenue)}`}>
                      <ForecastStatusBadge status={o.status} />
                    </Link>
                  ) : (
                    <span className="text-ink-faint">–</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- selected month

function Row({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/60 py-1.5 text-sm last:border-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right tabular">
        {value}
        {note && <span className="block text-[11px] text-ink-faint">{note}</span>}
      </dd>
    </div>
  )
}

/** How the outlook arrived at this month's number, with the actual inputs. */
export function OutlookBreakdown({ m }: { m: OutlookMonth }) {
  const blended = 0.4 * m.factors.pace + 0.3 * m.factors.trend + 0.3 * m.factors.demand
  return (
    <dl>
      <Row label="On the books today" value={`${formatNumber(m.otbRoomNights)} RN · ${formatCurrencyCompact(m.otbRevenue)}`} note={`${formatPercent(m.roomAvailable ? (m.otbRoomNights / m.roomAvailable) * 100 : null, 1)} of ${formatNumber(m.roomAvailable)} room available`} />
      <Row label="Same time last year (STLY)" value={`${formatNumber(m.stlyRoomNights)} RN`} note={`Pace ${m.pace === null ? '–' : formatPercent(m.pace * 100, 0)} → factor ${times(m.factors.pace)}`} />
      <Row label="Pick-up, last 28 days" value={<span className={tone(m.pickup28 - m.lyPickup28)}>{signed(m.pickup28)} RN</span>} note={`Last year ${signed(m.lyPickup28)} → factor ${times(m.factors.trend)}`} />
      <Row label="Market demand" value="not connected" note={`Neutral factor ${times(m.factors.demand)} until market data is available`} />
      <Row label="Last year's remaining pick-up" value={`${formatNumber(m.remainingLy)} RN`} note={`× blended factor ${times(blended)} (40% pace, 30% trend, 30% demand)`} />
      <Row label="Seasonality" value={m.seasonIndex === null ? '–' : `index ${formatNumber(m.seasonIndex, 2)}`} note={`Seasonal weight ${formatPercent(m.factors.seasonWeight * 100, 0)}, larger for months further ahead`} />
      <Row
        label="Forecast"
        value={<B>{`${formatNumber(m.forecastRoomNights)} RN · ${formatCurrencyCompact(m.forecastRevenue)}`}</B>}
        note={`Occ ${formatPercent(m.forecastOccupancy, 1)} · ADR ${formatCurrencyCompact(m.forecastAdr)} · RevPAR ${formatCurrencyCompact(m.forecastRevpar)}`}
      />
      <Row
        label="Goal range"
        value={`${formatNumber(m.goalLowRoomNights)} – ${formatNumber(m.goalHighRoomNights)} RN`}
        note={`${formatCurrencyCompact(m.goalLowRevenue)} – ${formatCurrencyCompact(m.goalHighRevenue)}`}
      />
      <Row label="Last year actual" value={`${formatNumber(m.lyRoomNights)} RN · ${formatCurrencyCompact(m.lyRevenue)}`} />
    </dl>
  )
}

const VERSION_METRICS = [
  { key: 'revenue', label: 'Revenue', format: (v: number | null) => formatCurrencyCompact(v) },
  { key: 'roomNights', label: 'Room nights', format: (v: number | null) => formatNumber(v) },
  { key: 'occupancy', label: 'Occupancy', format: (v: number | null) => formatPercent(v, 1) },
  { key: 'adr', label: 'ADR', format: (v: number | null) => formatCurrencyCompact(v) },
] as const

/** The month's official workflow forecast, with its actions, or the way to create one. */
export function OfficialPanel({
  month,
  detail,
  canGenerate,
  nextMonth,
}: {
  month: OutlookMonth
  detail: ForecastDetail | null
  canGenerate: boolean
  nextMonth: string
}) {
  if (!detail) {
    const isNext = month.monthStart === nextMonth
    return (
      <div className="flex h-full flex-col justify-center gap-3 py-6 text-sm">
        <p className="text-ink-muted">
          {isNext
            ? `There is no official forecast for ${month.label} yet. Generating one creates a Draft from the system method; the team can then adjust it, submit it and approve it.`
            : month.monthStart < nextMonth
              ? `No official forecast was made for ${month.label}.`
              : `Official forecasts are made one month ahead. ${month.label} opens for forecasting on ${formatIsoDate(monthBefore(month.monthStart))}. Until then, use the outlook on the left as the goal.`}
        </p>
        {isNext && canGenerate && (
          <div>
            <GenerateButton targetMonth={month.monthStart} monthLabel={month.label} stayOnPage />
          </div>
        )}
        {isNext && !canGenerate && <p className="text-xs text-ink-faint">Ask an analyst or admin to generate it.</p>}
      </div>
    )
  }

  const columns = [
    { key: 'system', label: 'System', values: detail.system },
    { key: 'current', label: `Current · rev ${detail.current.revisionNo}`, values: detail.current.values },
    { key: 'approved', label: detail.approved ? `Approved · rev ${detail.approved.revisionNo}` : 'Approved', values: detail.approved?.values ?? null },
    { key: 'actual', label: detail.actual ? (detail.actual.complete ? 'Actual' : 'Actual to date') : 'Actual', values: detail.actual },
  ]
  const officialRevenue = (detail.approved ?? detail.current).values.revenue
  const gap = pctChange(month.forecastRevenue, officialRevenue)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ForecastStatusBadge status={detail.status} />
          <span className="text-xs text-ink-muted">
            {plural(detail.revisions.length, 'revision')} · {plural(detail.timeline.filter((t) => t.type === 'comment').length, 'comment')}
          </span>
        </div>
        <Link href={`/forecast/${detail.id}`} className="text-xs text-accent hover:underline">
          Open full forecast: history, comments &amp; method →
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Official forecast versions for {month.label}</caption>
          <thead>
            <tr className="border-b border-line text-xs">
              <th scope="col" className="py-1.5 pr-2 text-left font-bold">Metric</th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-2 py-1.5 text-right font-bold ${c.key === 'current' ? 'text-accent' : ''}`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {VERSION_METRICS.map((m) => (
              <tr key={m.key} className="border-b border-line/60">
                <th scope="row" className="py-1.5 pr-2 text-left font-normal text-ink-muted">{m.label}</th>
                {columns.map((c) => (
                  <td key={c.key} className={`px-2 py-1.5 text-right tabular ${c.key === 'current' ? 'font-bold' : ''} ${c.values ? '' : 'text-ink-faint'}`}>
                    {c.values ? m.format(c.values[m.key] ?? null) : '–'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gap !== null && !month.inProgress && (
        <p className="text-xs text-ink-muted">
          The 12-month outlook is <span className={tone(gap)}>{formatSignedPercent(gap)}</span> vs the official revenue for this month
          {Math.abs(gap) >= 5 ? ', worth a look before approving.' : '.'}
        </p>
      )}
      <ForecastActions forecastId={detail.id} currentRevisionId={detail.current.id} current={detail.current.values} system={detail.system} actions={detail.actions} />
    </div>
  )
}

function monthBefore(monthStart: string): string {
  const [y, m] = monthStart.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
}
