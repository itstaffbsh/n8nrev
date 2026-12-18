import type { Metadata } from 'next'
import { DataAdminManager } from '@/components/data-admin/DataAdminManager'
import { Badge } from '@/components/ui/Badge'
import { manageableRoles } from '@/lib/auth/permissions'
import { requirePermission } from '@/server/auth/session'
import { getPerformanceRepository } from '@/server/data/repository'
import { getDb } from '@/server/db/client'
import { listUsers } from '@/server/users/service'

export const metadata: Metadata = { title: 'Data Admin · Users' }

/**
 * Hidden user administration console accessible directly at /data-admin (not listed in the sidebar).
 * Provides full user CRUD (create, edit, deactivate/reactivate, permanent delete) and direct password reset.
 */
export default async function DataAdminPage() {
  const user = await requirePermission('users:manage')
  const [users, villas] = await Promise.all([listUsers(await getDb()), getPerformanceRepository().getVillas()])
  const areas = [...new Set(villas.map((v) => v.area))].sort()

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">Data Admin · User Management</h1>
            <Badge tone="accent">/data-admin</Badge>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Direct user CRUD and password reset console.
            {user.role === 'admin' && ' As an Admin you can manage Analysts and Viewers.'}
          </p>
        </div>
      </header>

      <DataAdminManager
        users={users}
        areas={areas}
        actor={{ id: user.id, role: user.role }}
        manageableRoles={manageableRoles(user.role)}
      />
    </div>
  )
}
