import type { Metadata } from 'next'
import { Card } from '@/components/ui/Card'
import { UsersManager } from '@/components/users/UsersManager'
import { can, manageableRoles } from '@/lib/auth/permissions'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getPerformanceRepository } from '@/server/data/repository'
import { listUsers } from '@/server/users/service'

export const metadata: Metadata = { title: 'Users' }

export default async function UsersPage() {
  const user = await requirePermission('users:view')
  const [users, villas] = await Promise.all([listUsers(await getDb()), getPerformanceRepository().getVillas()])
  const areas = [...new Set(villas.map((v) => v.area))].sort()

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header>
        <h1 className="text-xl font-bold">Users</h1>
        <p className="text-xs text-ink-muted">
          {users.filter((u) => u.status === 'active').length} active · {users.length} total
          {user.role === 'admin' && ' · As an Admin you can manage Analysts and Viewers'}
        </p>
      </header>
      <Card>
        <UsersManager
          users={users}
          areas={areas}
          actor={{ id: user.id, role: user.role }}
          canManage={can(user.role, 'users:manage')}
          manageableRoles={manageableRoles(user.role)}
        />
      </Card>
    </div>
  )
}
