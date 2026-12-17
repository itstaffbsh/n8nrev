'use client'

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { formatCompact, formatCurrencyCompact } from '@/lib/format'
import { ChartTooltipCard } from './ChartTooltip'
import { AXIS_TICK, CHART_COLORS } from './theme'

export interface VersionBar {
  label: string
  value: number
  note?: string
}

/** One value per version (OTB, System, Current, Approved, Actual): one series, labeled bars, no legend. */
export function VersionBarChart({ data }: { data: VersionBar[] }) {
  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const row = payload?.[0]?.payload as VersionBar | undefined
    if (!active || !row) return null
    return <ChartTooltipCard title={row.label} rows={[{ label: 'Revenue', value: formatCurrencyCompact(row.value), color: CHART_COLORS.series }, ...(row.note ? [{ label: 'Note', value: row.note }] : [])]} />
  }
  const height = data.length * 38 + 30

  return (
    <div role="img" aria-label="Revenue by forecast version" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height }}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} barCategoryGap={8}>
          <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatCompact(v)} />
          <YAxis type="category" dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} width={120} />
          <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} isAnimationActive={false} />
          <Bar dataKey="value" fill={CHART_COLORS.series} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" formatter={(v: unknown) => formatCompact(Number(v))} fill={CHART_COLORS.tick} fontSize={11} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
