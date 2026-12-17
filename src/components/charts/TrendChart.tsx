'use client'

import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { TrendPoint } from '@/lib/dashboard/types'
import { formatCompact, formatCurrencyCompact, formatNumber, formatPercent } from '@/lib/format'
import { AXIS_TICK, CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

type TrendMetric = 'revenue' | 'roomNights' | 'occupancy'

const METRICS: Record<TrendMetric, { label: string; tick: (v: number) => string; full: (v: number | null) => string }> = {
  revenue: { label: 'Revenue', tick: (v) => formatCompact(v), full: formatCurrencyCompact },
  roomNights: { label: 'Room nights', tick: (v) => formatCompact(v), full: (v) => formatNumber(v) },
  occupancy: { label: 'Occupancy', tick: (v) => `${v}%`, full: (v) => formatPercent(v, 1) },
}

interface TrendChartProps {
  data: TrendPoint[]
  metric: TrendMetric
  variant?: 'line' | 'area'
  height?: number
}

/** Single-series trend over time (line or area), with a crosshair tooltip. One series, so no legend. */
export function TrendChart({ data, metric, variant = 'line', height = 220 }: TrendChartProps) {
  const m = METRICS[metric]
  const color = CHART_COLORS.series

  const renderTooltip = ({ active, payload, label }: TooltipContentProps) => {
    const point = payload?.[0]?.payload as TrendPoint | undefined
    if (!active || !point) return null
    return (
      <ChartTooltipCard
        title={label}
        rows={[
          { label: m.label, value: m.full(point[metric]), color },
          ...(metric !== 'occupancy' ? [{ label: 'ADR', value: formatCurrencyCompact(point.adr) }] : []),
          ...(metric === 'occupancy' ? [{ label: 'Nights sold / bookable', value: `${formatNumber(point.roomNights)} / ${formatNumber(point.bookableNights)}` }] : []),
          ...(point.partialNote ? [{ label: 'Partial month', value: point.partialNote }] : []),
        ]}
      />
    )
  }

  const axes = (
    <>
      <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} minTickGap={12} interval="preserveStartEnd" />
      <YAxis
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        width={44}
        tickFormatter={m.tick}
        domain={metric === 'occupancy' ? [0, 100] : [0, 'auto']}
      />
      <Tooltip content={renderTooltip} cursor={{ stroke: CHART_COLORS.axis, strokeWidth: 1 }} isAnimationActive={false} />
    </>
  )
  const activeDot = { r: 4, fill: color, stroke: CHART_COLORS.surface, strokeWidth: 2 }

  if (data.length === 0) {
    return <p className="flex items-center justify-center text-sm text-ink-muted" style={{ height }}>No data for these filters.</p>
  }

  return (
    <div role="img" aria-label={`${m.label} trend chart`} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height }}>
        {variant === 'area' ? (
          <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {axes}
            <Area type="monotone" dataKey={metric} stroke={color} strokeWidth={2} fill={`url(#fill-${metric})`} activeDot={activeDot} isAnimationActive={false} />
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            {axes}
            <Line type="monotone" dataKey={metric} stroke={color} strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
