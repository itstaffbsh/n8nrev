import type { Metadata } from 'next'
import Link from 'next/link'
import { AuditTable } from '@/components/audit/AuditTable'
import { Card } from '@/components/ui/Card'
import { AUDIT_GROUPS, auditQuerySchema, listAudit } from '@/server/audit-query'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'

export const metadata: Metadata = { title: 'Audit log' }

const PAGE = 100

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission('audit:view')
  const raw = await searchParams
  const parsed = auditQuerySchema.safeParse({ group: raw.group, before: raw.before, limit: PAGE })
  const query = parsed.success ? parsed.data : { limit: PAGE }
  const entries = await listAudit(await getDb(), query)
  const last = entries[entries.length - 1]
  const link = (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))
    return q.size ? `/audit?${q}` : '/audit'
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header>
        <h1 className="text-xl font-bold">Audit log</h1>
        <p className="text-xs text-ink-muted">Sign-ins, user and permission changes, forecast decisions and data syncs. Entries cannot be edited or deleted from the app.</p>
      </header>
      <nav aria-label="Filter audit log" className="flex flex-wrap gap-2">
        {[['', 'All'], ...Object.entries(AUDIT_GROUPS)].map(([key, label]) => {
          const active = (query as { group?: string }).group === key || (!key && !(query as { group?: string }).group)
          return (
            <Link
              key={key || 'all'}
              href={link({ group: key || undefined })}
              aria-current={active ? 'page' : undefined}
              className={`rounded-full border px-3 py-1 text-xs ${active ? 'border-accent-strong bg-accent-strong/15 text-accent' : 'border-line-strong text-ink-muted hover:text-ink'}`}
            >
              {label}
            </Link>
          )
        })}
      </nav>
      <Card>
        <AuditTable entries={entries} />
        {entries.length === PAGE && last && (
          <div className="mt-3 flex justify-end">
            <Link href={link({ group: (query as { group?: string }).group, before: last.id })} className="text-sm text-accent hover:underline">Older entries →</Link>
          </div>
        )}
      </Card>
    </div>
  )
}
