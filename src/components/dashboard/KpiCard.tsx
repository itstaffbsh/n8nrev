import type { KpiKey, KpiValue } from '@/lib/dashboard/types'
import { formatCurrencyCompact, formatDays, formatNumber, formatPercent } from '@/lib/format'

const FORMATTERS: Record<KpiKey, (v: number | null) => string> = {
  rsv: (v) => formatNumber(v),
  revenue: formatCurrencyCompact,
  adr: formatCurrencyCompact,
  revpar: formatCurrencyCompact,
  rns: (v) => formatNumber(v),
  occupancy: (v) => formatPercent(v, 2),
  leadTime: formatDays,
  cancellationRate: (v) => formatPercent(v, 1),
}

const DESCRIPTIONS: Record<KpiKey, string> = {
  rsv: 'Reservations checking in during the period (cancelled excluded)',
  revenue: 'Room revenue for nights stayed in the period',
  adr: 'Average Daily Rate = Revenue ÷ Room Nights Sold',
  revpar: 'Revenue per available night = Revenue ÷ Bookable Nights',
  rns: 'Room Nights Sold in the period',
  occupancy: 'Occupancy = Room Nights Sold ÷ Bookable Nights (blocked and owner nights are not bookable, as in Guesty)',
  leadTime: 'Average days between booking and check-in',
  cancellationRate: 'Cancelled ÷ all reservations checking in during the period',
}

export function formatKpiValue(kpi: KpiValue): string {
  return FORMATTERS[kpi.key](kpi.value)
}

function ChangeIndicator({ kpi, comparisonLabel }: { kpi: KpiValue; comparisonLabel: string }) {
  if (kpi.change === null) {
    return <p className="mt-1 h-4 text-xs text-ink-faint">no comparison</p>
  }
  const rounded = Math.round(kpi.change * 10) / 10
  const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat'
  const good = kpi.higherIsBetter === null || direction === 'flat' ? null : (direction === 'up') === kpi.higherIsBetter
  const color = good === null ? 'text-ink-muted' : good ? 'text-good' : 'text-bad'
  const arrow = direction === 'up' ? '▲' : direction === 'down' ? '▼' : '■'
  const unit = kpi.changeUnit === 'pp' ? ' pp' : '%'
  const text = `${rounded > 0 ? '+' : ''}${formatNumber(rounded, 1)}${unit}`

  return (
    <p className={`mt-1 h-4 text-xs tabular ${color}`} title={`Compared with ${comparisonLabel}: ${FORMATTERS[kpi.key](kpi.previous)}`}>
      <span aria-hidden>{arrow} </span>
      {text}
      <span className="sr-only"> {direction === 'flat' ? 'no change' : direction === 'up' ? 'increase' : 'decrease'} vs {comparisonLabel}</span>
    </p>
  )
}

/** One KPI: label, value, and change vs the previous equivalent period. */
export function KpiCard({ kpi, comparisonLabel }: { kpi: KpiValue; comparisonLabel: string }) {
  return (
    <div className="flex flex-col items-center px-2 py-3 text-center" title={DESCRIPTIONS[kpi.key]}>
      <p className="text-sm font-bold uppercase tracking-wide text-ink">{kpi.label}</p>
      <p className="mt-2 text-2xl text-ink lg:text-[28px]">{formatKpiValue(kpi)}</p>
      <ChangeIndicator kpi={kpi} comparisonLabel={comparisonLabel} />
    </div>
  )
}
