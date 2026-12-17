'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, ReferenceArea, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis, useXAxisScale, useYAxisScale, type TooltipContentProps } from 'recharts'
import { Select } from '@/components/ui/Select'
import type { OfficialForecast, OutlookMonth } from '@/lib/forecast/types'
import { formatCompact, formatCurrencyCompact, formatNumber, formatPercent } from '@/lib/format'
import { AXIS_TICK, CHART_COLORS } from './theme'
import { ChartTooltipCard } from './ChartTooltip'

type Metric = 'roomNights' | 'revenue'

const COLORS = {
  otb: CHART_COLORS.series,
  range: CHART_COLORS.tick,
  lastYear: '#efefef',
  official: CHART_COLORS.categorical[1],
}

interface Row {
  key: string
  label: string
  otb: number
  remaining: number
  forecast: number
  low: number
  high: number
  lastYear: number | null
  official: number | null
  officialLabel: string | null
  occupancy: number | null
  inProgress: boolean
}

function Swatch({ color, faint = false, round = false, line = false }: { color: string; faint?: boolean; round?: boolean; line?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block ${line ? 'h-2.5 w-0.5' : 'h-2.5 w-2.5'} ${round ? 'rounded-full' : 'rounded-sm'}`}
      style={{ background: color, opacity: faint ? 0.4 : 1 }}
    />
  )
}

/** Goal range whiskers (low–high with end caps), drawn with the chart's own axis scales. */
function GoalRanges({ rows }: { rows: Row[] }) {
  const x = useXAxisScale()
  const y = useYAxisScale()
  if (!x || !y) return null
  return (
    <g aria-hidden pointerEvents="none">
      {rows.map((r) => {
        const cx = x(r.label, { position: 'middle' })
        const top = y(r.high)
        const bottom = y(r.low)
        if (cx === undefined || top === undefined || bottom === undefined) return null
        return (
          <g key={r.key} stroke={COLORS.range} strokeWidth={1.5}>
            <line x1={cx} x2={cx} y1={top} y2={bottom} />
            <line x1={cx - 6} x2={cx + 6} y1={top} y2={top} />
            <line x1={cx - 6} x2={cx + 6} y1={bottom} y2={bottom} />
          </g>
        )
      })}
    </g>
  )
}

/**
 * Monthly forecast goal for the next 12 months: what is on the books (solid), the expected rest
 * (faint), the goal range (whisker), last year's actual (dot) and, where one exists, the official
 * workflow forecast (diamond). Clicking a month selects it for the panel below (?month=).
 */
export function OutlookChart({ months, official, selected }: { months: OutlookMonth[]; official: OfficialForecast[]; selected: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const [metric, setMetric] = useState<Metric>('roomNights')
  const rev = metric === 'revenue'
  const fmt = rev ? formatCurrencyCompact : (v: number | null) => formatNumber(v)
  const officialBy = new Map(official.map((o) => [o.targetMonth, o]))

  const rows: Row[] = months.map((m, i) => {
    const [mon, year] = m.label.split(' ') as [string, string]
    const forecast = rev ? m.forecastRevenue : m.forecastRoomNights
    const otb = rev ? m.otbRevenue : m.otbRoomNights
    const low = rev ? m.goalLowRevenue : m.goalLowRoomNights
    const high = rev ? m.goalHighRevenue : m.goalHighRoomNights
    const o = officialBy.get(m.monthStart)
    return {
      key: m.monthStart,
      // Year only where it changes: on the first month and on January ("Dec 26", "Jan 27", "Feb" ...).
      label: i === 0 || mon === 'Jan' ? `${mon} ${year.slice(2)}` : mon,
      otb,
      remaining: Math.max(0, forecast - otb),
      forecast,
      low,
      high,
      lastYear: rev ? m.lyRevenue : m.lyRoomNights,
      official: o ? (rev ? o.values.revenue : o.values.roomNights) : null,
      officialLabel: o?.versionLabel ?? null,
      occupancy: m.forecastOccupancy,
      inProgress: m.inProgress,
    }
  })
  const selectedRow = rows.find((r) => r.key === selected)

  const select = (index: number) => {
    const row = rows[index]
    if (row) router.push(`${pathname}?month=${row.key.slice(0, 7)}#month`, { scroll: false })
  }

  const renderTooltip = ({ active, payload }: TooltipContentProps) => {
    const r = payload?.[0]?.payload as Row | undefined
    if (!active || !r) return null
    return (
      <ChartTooltipCard
        title={`${months.find((m) => m.monthStart === r.key)?.label ?? r.label}${r.inProgress ? ' (in progress)' : ''}`}
        rows={[
          { label: 'Forecast', value: fmt(r.forecast), color: COLORS.otb },
          { label: 'On the books', value: fmt(r.otb) },
          { label: 'Goal range', value: `${fmt(r.low)} – ${fmt(r.high)}`, color: COLORS.range },
          { label: 'Last year', value: fmt(r.lastYear), color: COLORS.lastYear },
          ...(r.official !== null ? [{ label: `Official (${r.officialLabel})`, value: fmt(r.official), color: COLORS.official }] : []),
          { label: 'Forecast occupancy', value: formatPercent(r.occupancy, 1) },
        ]}
      />
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5"><Swatch color={COLORS.otb} />On the books</span>
          <span className="flex items-center gap-1.5"><Swatch color={COLORS.otb} faint />Expected pick-up</span>
          <span className="flex items-center gap-1.5"><Swatch color={COLORS.range} line />Goal range (low–high)</span>
          <span className="flex items-center gap-1.5"><Swatch color={COLORS.lastYear} round />Last year actual</span>
          <span className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2 w-2 rotate-45" style={{ background: COLORS.official }} />Official forecast</span>
        </div>
        <Select
          label="Show"
          layout="hidden-label"
          className="w-40"
          hidePlaceholder
          value={metric}
          onChange={(v) => setMetric(v as Metric)}
          options={[
            { value: 'roomNights', label: 'Room nights' },
            { value: 'revenue', label: 'Revenue' },
          ]}
        />
      </div>
      <div role="img" aria-label="Forecast per month for the next 12 months: on the books, expected pick-up, goal range, last year and official forecast" className="cursor-pointer" style={{ height: 320 }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height: 320 }}>
          <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="28%" onClick={(state) => {
              // Recharts gives the index as a number or a numeric string.
              const index = Number(state?.activeIndex ?? Number.NaN)
              if (Number.isInteger(index)) select(index)
            }}>
            <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
            {selectedRow && <ReferenceArea x1={selectedRow.label} x2={selectedRow.label} fill="#ffffff" fillOpacity={0.06} stroke={CHART_COLORS.axis} strokeDasharray="3 3" />}
            <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} interval={0} />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatCompact(v)} />
            <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} isAnimationActive={false} />
            <Bar dataKey="otb" stackId="f" fill={COLORS.otb} maxBarSize={34} isAnimationActive={false} />
            <Bar dataKey="remaining" stackId="f" fill={COLORS.otb} fillOpacity={0.4} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false} />
            {/* Invisible: only makes the Y axis reach the top of every goal range. */}
            <Scatter dataKey="high" shape={() => <g />} isAnimationActive={false} legendType="none" tooltipType="none" />
            <GoalRanges rows={rows} />
            <Scatter
              dataKey="lastYear"
              isAnimationActive={false}
              shape={(p: { cx?: number; cy?: number }) => (p.cx == null || p.cy == null || Number.isNaN(p.cy) ? <g /> : <circle cx={p.cx} cy={p.cy} r={4} fill={COLORS.lastYear} stroke={CHART_COLORS.surface} strokeWidth={2} />)}
            />
            <Scatter
              dataKey="official"
              isAnimationActive={false}
              shape={(p: { cx?: number; cy?: number }) =>
                p.cx == null || p.cy == null || Number.isNaN(p.cy) ? <g /> : <rect x={p.cx - 5} y={p.cy - 5} width={10} height={10} transform={`rotate(45 ${p.cx} ${p.cy})`} fill={COLORS.official} stroke={CHART_COLORS.surface} strokeWidth={2} />
              }
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-ink-faint">Click a month to see its details and official forecast below.</p>
    </div>
  )
}
