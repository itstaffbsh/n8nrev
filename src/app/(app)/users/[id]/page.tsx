import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { AuditTable } from '@/components/audit/AuditTable'
import { Badge, RoleBadge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { PERMISSIONS, permissionsFor } from '@/lib/auth/permissions'
import { formatDateTime } from '@/lib/format'
import { listAudit } from '@/server/audit-query'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getUser } from '@/server/users/service'

export const metadata: Metadata = { title: 'User' }

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requirePermission('users:view')
  const id = z.string().uuid().safeParse((await params).id)
  if (!id.success) notFound()
  const db = await getDb()
  const user = await getUser(db, id.data)
  if (!user) notFound()

  // Activity by this user, and changes made to this user by others (audit access is separate).
  const canSeeAudit = permissionsFor(viewer.role).includes('audit:view')
  const [byUser, aboutUser] = canSeeAudit
    ? await Promise.all([listAudit(db, { actor: user.id, limit: 25 }), listAudit(db, { target: user.id, limit: 25 })])
    : [[], []]

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <Link href="/users" className="text-xs text-accent hover:underline">← All users</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{user.name}</h1>
        <RoleBadge role={user.role} />
        {user.status === 'deactivated' ? <Badge tone="bad">Deactivated</Badge> : !user.hasPassword ? <Badge tone="warn">Invited</Badge> : <Badge tone="good">Active</Badge>}
      </header>

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Card title="Details">
          <dl className="space-y-2 text-sm">
            {[
              ['Email', user.email],
              ['Areas', user.areaAccess ? user.areaAccess.join(', ') : 'All areas'],
              ['Created', formatDateTime(user.createdAt)],
              ['Last sign-in', user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Never'],
              ...(user.lockedUntil ? [['Locked until', formatDateTime(user.lockedUntil)]] : []),
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-ink-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 mb-2 text-xs font-bold">What this role can do</h3>
          <ul className="space-y-1 text-sm text-ink-muted">
            {permissionsFor(user.role).map((p) => (
              <li key={p}><span aria-hidden className="text-good">✓</span> {PERMISSIONS[p]}</li>
            ))}
          </ul>
        </Card>

        <div className="space-y-5">
          {canSeeAudit ? (
            <>
              <Card title="Recent activity" subtitle="What this user did">
                <AuditTable entries={byUser} />
              </Card>
              <Card title="Account changes" subtitle="Changes made to this account">
                <AuditTable entries={aboutUser} />
              </Card>
            </>
          ) : (
            <Card title="Activity">
              <p className="text-sm text-ink-muted">Activity history is visible to Admins.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
