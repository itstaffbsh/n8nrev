import { DataTable } from '@/components/ui/DataTable'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import { STATUS_LABELS } from '@/lib/forecast/types'
import { formatDateTime, formatNumber } from '@/lib/format'
import type { AuditEntryView } from '@/server/audit-query'

const LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.account_locked': 'Account locked',
  'auth.logout': 'Signed out',
  'auth.password_set': 'Set password via link',
  'auth.password_changed': 'Changed own password',
  'user.created': 'Created user',
  'user.updated': 'Updated user',
  'user.role_changed': 'Changed role',
  'user.access_changed': 'Changed area access',
  'user.deactivated': 'Deactivated user',
  'user.reactivated': 'Reactivated user',
  'user.deleted': 'Deleted user',
  'user.password_reset': 'Reset user password',
  'user.password_reset_link': 'Created password link',
  'forecast.generated': 'Generated forecast',
  'forecast.adjusted': 'Adjusted forecast',
  'forecast.submitted': 'Submitted forecast',
  'forecast.approved': 'Approved forecast',
  'forecast.returned': 'Returned forecast',
  'forecast.overridden': 'Overrode forecast',
  'forecast.commented': 'Commented',
  'integration.sync': 'Data sync',
}

const KEY_LABELS: Record<string, string> = {
  roomNights: 'Room nights', adr: 'ADR', reservations: 'Reservations', revenue: 'Revenue', occupancy: 'OCC',
  areaAccess: 'Areas', failedAttempts: 'Failed attempts', minutes: 'Minutes', length: 'Characters',
}
const VALUE_LABELS: Record<string, string> = { ...STATUS_LABELS, ...ROLE_LABELS }
// Shown elsewhere (the Target column) or not useful to readers.
const HIDDEN_KEYS = new Set(['changes', 'month', 'provider'])

function formatValue(key: string, v: unknown): string {
  if (v === null || v === undefined) return '–'
  if (typeof v === 'number') return key === 'occupancy' ? `${v.toFixed(1)}%` : formatNumber(v)
  if (typeof v === 'string') return VALUE_LABELS[v] ?? v
  if (Array.isArray(v)) return v.map((x) => formatValue(key, x)).join(', ')
  return JSON.stringify(v)
}

const label = (k: string) => KEY_LABELS[k] ?? k.charAt(0).toUpperCase() + k.slice(1)

/** Compact, readable summary of the details JSON (never contains secrets). */
function summarize(details: Record<string, unknown>): string {
  return Object.entries(details)
    .filter(([k]) => !HIDDEN_KEYS.has(k))
    .map(([k, v]) => {
      if (v && typeof v === 'object' && !Array.isArray(v) && 'from' in v && 'to' in v) {
        const o = v as { from: unknown; to: unknown }
        return `${label(k)}: ${formatValue(k, o.from)} → ${formatValue(k, o.to)}`
      }
      return `${label(k)}: ${formatValue(k, v)}`
    })
    .join(' · ')
}

export function AuditTable({ entries }: { entries: AuditEntryView[] }) {
  return (
    <DataTable<AuditEntryView>
      caption="Audit log"
      rows={entries}
      rowKey={(e) => String(e.id)}
      emptyText="No entries."
      columns={[
        { key: 'when', header: 'When', render: (e) => <span className="whitespace-nowrap text-ink-muted">{formatDateTime(e.occurredAt)}</span> },
        { key: 'who', header: 'Who', render: (e) => e.actorName ?? <span className="text-ink-muted">{e.actorEmail ?? 'System'}</span> },
        {
          key: 'action',
          header: 'Action',
          render: (e) => <span className={e.action === 'auth.login_failed' || e.action === 'auth.account_locked' ? 'text-bad' : ''}>{LABELS[e.action] ?? e.action}</span>,
        },
        { key: 'target', header: 'Target', render: (e) => e.targetLabel ?? <span className="text-ink-faint">{e.targetType ?? ''}</span> },
        {
          key: 'details',
          header: 'Details',
          className: 'max-w-[480px] text-xs text-ink-muted',
          render: (e) => {
            const changes = e.details.changes as Record<string, { from: number; to: number }> | undefined
            return (
              <>
                {summarize(e.details)}
                {changes && (
                  <span className="block">
                    {Object.entries(changes)
                      .map(([k, c]) => `${label(k)} ${formatValue(k, c.from)} → ${formatValue(k, c.to)}`)
                      .join(' · ')}
                  </span>
                )}
              </>
            )
          },
        },
        { key: 'ip', header: 'IP', render: (e) => <span className="text-xs text-ink-faint">{e.ip ?? ''}</span> },
      ]}
    />
  )
}
