'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { AreaRow } from '@/lib/dashboard/types'
import { formatCompact, formatCurrencyCompact, formatNumber } from '@/lib/format'
import { AXIS_TICK, CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

/** Horizontal bars: revenue by area, largest first. One series, so no legend. */
export function AreaRevenueChart({ data }: { data: AreaRow[] }) {
  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const row = payload?.[0]?.payload as AreaRow | undefined
    if (!active || !row) return null
    return (
      <ChartTooltipCard
        title={row.area}
        rows={[
          { label: 'Revenue', value: formatCurrencyCompact(row.revenue), color: CHART_COLORS.series },
          { label: 'Room nights', value: formatNumber(row.roomNights) },
          { label: 'ADR', value: formatCurrencyCompact(row.adr) },
        ]}
      />
    )
  }

  if (data.length === 0) return <p className="py-16 text-center text-sm text-ink-muted">No data for these filters.</p>
  const height = Math.max(120, data.length * 30 + 30)

  return (
    <div role="img" aria-label="Revenue by area bar chart" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height }}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
          <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatCompact(v)} />
          <YAxis type="category" dataKey="area" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} width={88} />
          <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} isAnimationActive={false} />
          <Bar dataKey="revenue" fill={CHART_COLORS.series} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
