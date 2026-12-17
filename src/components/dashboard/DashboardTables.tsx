import { DataTable } from '@/components/ui/DataTable'
import type { ShareRow, VillaRankRow } from '@/lib/dashboard/types'
import { formatNumber, formatPercent } from '@/lib/format'

export function SourceTable({ rows }: { rows: ShareRow[] }) {
  return (
    <DataTable
      caption="Reservations by source"
      rows={rows}
      rowKey={(r) => r.name}
      columns={[
        { key: 'source', header: 'Source', render: (r) => r.name },
        { key: 'count', header: 'Count', align: 'right', render: (r) => formatNumber(r.count) },
        { key: 'share', header: 'Share', align: 'right', render: (r) => formatPercent(r.share, 2) },
      ]}
    />
  )
}

export function TopVillasTable({ rows, valueHeader }: { rows: VillaRankRow[]; valueHeader: string }) {
  return (
    <DataTable
      caption={`Top 5 villas by ${valueHeader}`}
      ranked
      rows={rows}
      rowKey={(r) => r.villaId}
      columns={[
        {
          key: 'name',
          header: 'Villa',
          render: (r) => (
            <span>
              {r.name}
              <span className="ml-1.5 text-xs text-ink-faint">
                {r.bedrooms} BR · {r.area}
              </span>
            </span>
          ),
        },
        { key: 'value', header: valueHeader, align: 'right', render: (r) => formatNumber(r.value) },
      ]}
    />
  )
}
