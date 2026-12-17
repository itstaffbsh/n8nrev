import type { KpiValue } from '@/lib/dashboard/types'
import { KpiCard } from './KpiCard'

/** Static class names so Tailwind generates them. */
const DESKTOP_COLUMNS: Record<number, string> = { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' }

/**
 * KPI grid laid out in columns of two (top/bottom), as in the reference design:
 * the first half of the list on top, the second half below
 * (e.g. RSV/RNS · Revenue/OCC · ADR/Lead Time · RevPAR/Cancellation).
 */
export function KpiPanel({ kpis, comparisonLabel }: { kpis: KpiValue[]; comparisonLabel: string }) {
  const half = Math.ceil(kpis.length / 2)
  const columns = kpis.slice(0, half).map((top, i) => [top, kpis[half + i]] as const)

  return (
    <div className={`grid grid-cols-2 gap-y-2 ${DESKTOP_COLUMNS[columns.length] ?? 'md:grid-cols-4'}`}>
      {columns.map(([top, bottom], i) => (
        // Dividers between columns: every 2nd column on mobile (2 per row), every column after the first on desktop.
        <div key={top.key} className={`flex flex-col justify-center border-ink/80 ${i % 2 === 1 ? 'border-l-2' : ''} ${i > 0 ? 'md:border-l-2' : ''}`}>
          <KpiCard kpi={top} comparisonLabel={comparisonLabel} />
          <hr className="mx-auto my-1 w-3/4 border-t-2 border-ink/80" />
          {bottom && <KpiCard kpi={bottom} comparisonLabel={comparisonLabel} />}
        </div>
      ))}
    </div>
  )
}
