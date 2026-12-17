import type { ReactNode } from 'react'

export interface Column<T> {
  key: string
  header: string
  align?: 'left' | 'right'
  render: (row: T, index: number) => ReactNode
  className?: string
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Show a 1., 2., 3. rank column. */
  ranked?: boolean
  emptyText?: string
  caption?: string
}

/** Compact table with the light-blue header used across the dashboard. */
export function DataTable<T>({ columns, rows, rowKey, ranked = false, emptyText = 'No data for these filters.', caption }: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-accent-strong/70">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="bg-accent-strong text-black">
            {ranked && <th scope="col" className="w-8 px-2 py-1.5 text-left font-bold"><span className="sr-only">Rank</span></th>}
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-2 py-1.5 font-bold ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length + (ranked ? 1 : 0)} className="px-2 py-6 text-center text-ink-muted">
                {emptyText}
              </td>
            </tr>
          )}
          {rows.map((row, i) => (
            <tr key={rowKey(row)} className="border-t border-line hover:bg-surface-2">
              {ranked && <td className="px-2 py-1.5 text-ink-muted tabular">{i + 1}.</td>}
              {columns.map((c) => (
                <td key={c.key} className={`px-2 py-1.5 ${c.align === 'right' ? 'text-right tabular' : 'text-left'} ${c.className ?? ''}`}>
                  {c.render(row, i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
