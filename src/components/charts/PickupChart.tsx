'use client'

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { PickupDay } from '@/lib/dashboard/types'
import { formatCurrencyCompact, formatNumber } from '@/lib/format'
import { AXIS_TICK, CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

const COLORS = { pickup: CHART_COLORS.series, negative: '#eb6263', average: CHART_COLORS.categorical[1] }

const signed = (v: number, decimals = 0) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatNumber(Math.abs(v), decimals)}`

/** Daily net pick-up (bars; net cancellations below zero) with its 7-day average (line). */
export function PickupChart({ data }: { data: PickupDay[] }) {
  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const d = payload?.[0]?.payload as PickupDay | undefined
    if (!active || !d) return null
    return (
      <ChartTooltipCard
        title={d.label}
        rows={[
          { label: 'Pick-up', value: `${signed(d.roomNights)} RN`, color: d.roomNights < 0 ? COLORS.negative : COLORS.pickup },
          { label: 'Revenue', value: `${d.revenue < 0 ? '−' : '+'}${formatCurrencyCompact(Math.abs(d.revenue))}` },
          { label: '7-day average', value: `${formatNumber(d.avg7, 1)} RN`, color: COLORS.average },
        ]}
      />
    )
  }

  const hasActivity = data.some((d) => d.roomNights !== 0)

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.pickup }} />Daily pick-up</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.negative }} />Net negative (cancellations)</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3" style={{ background: COLORS.average }} />7-day average</span>
      </div>
      {!hasActivity ? (
        <p className="py-16 text-center text-sm text-ink-muted">No bookings or cancellations in the last 30 days for stays in this period.</p>
      ) : (
        <div role="img" aria-label="Daily pick-up in room nights over the last 30 days, with 7-day average" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height: 260 }}>
            <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="20%">
              <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} minTickGap={16} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
              <ReferenceLine y={0} stroke={CHART_COLORS.axis} />
              <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} isAnimationActive={false} />
              <Bar dataKey="roomNights" radius={[3, 3, 3, 3]} maxBarSize={18} isAnimationActive={false}>
                {data.map((d) => (
                  <Cell key={d.date} fill={d.roomNights < 0 ? COLORS.negative : COLORS.pickup} />
                ))}
              </Bar>
              <Line type="monotone" dataKey="avg7" stroke={COLORS.average} strokeWidth={2} dot={false} activeDot={{ r: 4, fill: COLORS.average, stroke: CHART_COLORS.surface, strokeWidth: 2 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
