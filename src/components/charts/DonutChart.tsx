'use client'

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip, type TooltipContentProps } from 'recharts'
import type { CountryRow } from '@/lib/dashboard/types'
import { formatNumber, formatPercent } from '@/lib/format'
import { CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

const colorFor = (row: CountryRow) => (row.colorIndex === null ? CHART_COLORS.other : CHART_COLORS.categorical[row.colorIndex] ?? CHART_COLORS.other)

/** Donut with a legend list (name, share) beside it. Slices are separated by a 2px surface gap. */
export function DonutChart({ data, unitLabel = 'reservations' }: { data: CountryRow[]; unitLabel?: string }) {
  const total = data.reduce((sum, r) => sum + r.count, 0)

  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const row = payload?.[0]?.payload as CountryRow | undefined
    if (!active || !row) return null
    return (
      <ChartTooltipCard
        title={row.name}
        rows={[
          { label: 'Share', value: formatPercent(row.share), color: colorFor(row) },
          { label: 'Reservations', value: formatNumber(row.count) },
        ]}
      />
    )
  }

  if (total === 0) return <p className="py-16 text-center text-sm text-ink-muted">No data for these filters.</p>

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-44 w-44 shrink-0" role="img" aria-label="Guest country distribution donut chart">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 176, height: 176 }}>
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="name"
              innerRadius="62%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke={CHART_COLORS.surface}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((row) => (
                <Cell key={row.name} fill={colorFor(row)} />
              ))}
            </Pie>
            <Tooltip content={renderTooltip} isAnimationActive={false} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg text-ink tabular">{formatNumber(total)}</span>
          <span className="text-[11px] text-ink-muted">{unitLabel}</span>
        </div>
      </div>
      <ul className="w-full space-y-1 text-xs">
        {data.map((row) => (
          <li key={row.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-ink-muted">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorFor(row) }} />
              <span className="truncate">{row.name}</span>
            </span>
            <span className="tabular text-ink">{formatPercent(row.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
