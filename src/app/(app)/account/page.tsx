import type { Metadata } from 'next'
import { ChangePasswordForm } from '@/components/auth/ChangePasswordForm'
import { RoleBadge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { PERMISSIONS, permissionsFor } from '@/lib/auth/permissions'
import { requireUser } from '@/server/auth/session'

export const metadata: Metadata = { title: 'My account' }

export default async function AccountPage() {
  const user = await requireUser()
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-bold">{user.name}</h1>
        <RoleBadge role={user.role} />
      </header>
      <div className="grid max-w-[960px] gap-5 md:grid-cols-2">
        <Card title="Profile">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-ink-muted">Email</dt><dd>{user.email}</dd></div>
            <div><dt className="text-xs text-ink-muted">Areas</dt><dd>{user.areaAccess ? user.areaAccess.join(', ') : 'All areas'}</dd></div>
          </dl>
          <h3 className="mt-5 mb-2 text-xs font-bold">You can</h3>
          <ul className="space-y-1 text-sm text-ink-muted">
            {permissionsFor(user.role).map((p) => <li key={p}><span aria-hidden className="text-good">✓</span> {PERMISSIONS[p]}</li>)}
          </ul>
        </Card>
        <Card title="Change password" subtitle="Your other signed-in devices will be signed out.">
          <ChangePasswordForm />
        </Card>
      </div>
    </div>
  )
}
