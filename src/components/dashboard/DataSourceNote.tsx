import { Notice } from '@/components/ui/Notice'
import type { DataSourceInfo } from '@/lib/dashboard/types'
import { formatDateTime, formatIsoDate, formatNumber } from '@/lib/format'

function coverageLabel(source: Extract<DataSourceInfo, { kind: 'guesty' }>): string {
  return source.coverageFrom === source.coverageTo
    ? formatIsoDate(source.coverageFrom)
    : `${formatIsoDate(source.coverageFrom)} – ${formatIsoDate(source.coverageTo)}`
}

/** Short label for the page header: which data the numbers come from. */
export function dataSourceLabel(source: DataSourceInfo | undefined): string {
  return source?.kind === 'guesty' ? 'live Guesty data' : 'dummy data'
}

/** Text shown where the header names the comparison period. */
export function comparisonText(source: DataSourceInfo | undefined, comparisonLabel: string | null): string {
  if (comparisonLabel) return `vs ${comparisonLabel}`
  if (source?.kind === 'guesty' && source.comparisonDropped) return 'no comparison (earlier dates not synced from Guesty)'
  return 'no earlier period to compare'
}

/** Banner shown when the period is calculated from real Guesty reservations instead of the dummy data. */
export function DataSourceNote({ source }: { source: DataSourceInfo | undefined }) {
  if (source?.kind !== 'guesty') return null
  return (
    <Notice tone={source.rejected > 0 ? 'warning' : 'info'} title="Live data from Guesty">
      Real reservations for stays on {coverageLabel(source)}, loaded by the n8n workflow on {formatDateTime(source.syncedAt)}. Other dates
      still show dummy data.
      {source.comparisonDropped && ' The comparison is hidden because the earlier period has not been synced.'}
      {source.rejected > 0 && ` ${formatNumber(source.rejected)} reservations could not be stored and are missing from these numbers.`}
    </Notice>
  )
}
