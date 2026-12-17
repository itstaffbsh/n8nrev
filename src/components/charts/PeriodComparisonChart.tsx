'use client'

import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { Select } from '@/components/ui/Select'
import type { TrendPoint } from '@/lib/dashboard/types'
import { formatCompact, formatCurrencyCompact, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format'
import { AXIS_TICK, CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

type Metric = 'revpar' | 'occupancy' | 'adr' | 'revenue' | 'roomNights' | 'roomAvailable'

const METRICS: Record<Metric, { label: string; value: (p: TrendPoint) => number | null; tick: (v: number) => string; full: (v: number | null) => string; unit: 'pct' | 'pp' }> = {
  revpar: { label: 'RevPAR', value: (p) => (p.bookableNights ? p.revenue / p.bookableNights : null), tick: (v) => formatCompact(v), full: formatCurrencyCompact, unit: 'pct' },
  occupancy: { label: 'Occupancy', value: (p) => p.occupancy, tick: (v) => `${v}%`, full: (v) => formatPercent(v, 1), unit: 'pp' },
  adr: { label: 'ADR', value: (p) => p.adr, tick: (v) => formatCompact(v), full: formatCurrencyCompact, unit: 'pct' },
  revenue: { label: 'Room revenue', value: (p) => p.revenue, tick: (v) => formatCompact(v), full: formatCurrencyCompact, unit: 'pct' },
  roomNights: { label: 'Room nights sold', value: (p) => p.roomNights, tick: (v) => formatCompact(v), full: (v) => formatNumber(v), unit: 'pct' },
  roomAvailable: { label: 'Room available', value: (p) => p.bookableNights, tick: (v) => formatCompact(v), full: (v) => formatNumber(v), unit: 'pct' },
}

const COLORS = { current: CHART_COLORS.series, comparison: CHART_COLORS.other }

interface Row {
  label: string
  currentLabel: string
  comparisonLabel: string | null
  current: number | null
  comparison: number | null
}

/**
 * Grouped bars: each month (or day) of the selected period next to the same position in the
 * comparison period. Buckets are matched by position (1st month with 1st month, and so on).
 */
export function PeriodComparisonChart({ current, comparison, comparisonLabel }: { current: TrendPoint[]; comparison: TrendPoint[]; comparisonLabel: string | null }) {
  const [metric, setMetric] = useState<Metric>('revpar')
  const m = METRICS[metric]
  const hasComparison = comparison.length > 0

  const rows: Row[] = current.map((p, i) => {
    const c = comparison[i]
    return { label: p.label, currentLabel: p.label, comparisonLabel: c?.label ?? null, current: m.value(p), comparison: c ? m.value(c) : null }
  })

  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const row = payload?.[0]?.payload as Row | undefined
    if (!active || !row) return null
    const diff =
      row.current === null || row.comparison === null
        ? null
        : m.unit === 'pp'
          ? `${row.current - row.comparison > 0 ? '+' : ''}${formatNumber(row.current - row.comparison, 1)} pp`
          : row.comparison
            ? formatSignedPercent(((row.current - row.comparison) / Math.abs(row.comparison)) * 100)
            : null
    return (
      <ChartTooltipCard
        title={row.currentLabel}
        rows={[
          { label: m.label, value: m.full(row.current), color: COLORS.current },
          ...(hasComparison ? [{ label: `Comparison (${row.comparisonLabel ?? '–'})`, value: m.full(row.comparison), color: COLORS.comparison }] : []),
          ...(diff ? [{ label: 'Change', value: diff }] : []),
        ]}
      />
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.current }} />Selected period</span>
          {hasComparison && (
            <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.comparison }} />{comparisonLabel ?? 'Comparison period'}</span>
          )}
        </div>
        <Select
          label="Metric"
          layout="hidden-label"
          className="w-48"
          hidePlaceholder
          value={metric}
          onChange={(v) => setMetric(v as Metric)}
          options={(Object.keys(METRICS) as Metric[]).map((k) => ({ value: k, label: METRICS[k].label }))}
        />
      </div>
      {rows.length === 0 ? (
        <p className="py-16 text-center text-sm text-ink-muted">No data for these filters.</p>
      ) : (
        <div role="img" aria-label={`${m.label} by period, selected vs comparison`} style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height: 280 }}>
            <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%" barGap={2}>
              <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} minTickGap={8} interval="preserveStartEnd" />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={48} tickFormatter={m.tick} domain={metric === 'occupancy' ? [0, 100] : [0, 'auto']} />
              <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} isAnimationActive={false} />
              {hasComparison && <Bar dataKey="comparison" fill={COLORS.comparison} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />}
              <Bar dataKey="current" fill={COLORS.current} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
