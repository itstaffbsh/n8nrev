import type { ReactNode } from 'react'

export interface TooltipRow {
  label: string
  value: string
  color?: string
}

/** Shared tooltip card for every chart: title + label/value rows, values in text ink. */
export function ChartTooltipCard({ title, rows }: { title: ReactNode; rows: TooltipRow[] }) {
  return (
    <div className="min-w-40 rounded-md border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-xl shadow-black">
      <p className="mb-1 font-bold text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-ink-muted">
          <span className="flex items-center gap-1.5">
            {r.color && <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="tabular text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  )
}
