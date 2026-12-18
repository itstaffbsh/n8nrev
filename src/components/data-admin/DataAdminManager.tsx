'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Badge, RoleBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/ui/DataTable'
import { Select } from '@/components/ui/Select'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { canManageUser, ROLE_LABELS, ROLES, type Role } from '@/lib/auth/permissions'
import { formatDateTime } from '@/lib/format'
import type { UserSummary } from '@/lib/users/schemas'
import { AdminUserFormDialog } from './AdminUserFormDialog'
import { CredentialsDialog } from './CredentialsDialog'
import { ResetPasswordDialog } from './ResetPasswordDialog'

interface Props {
  users: UserSummary[]
  areas: string[]
  actor: { id: string; role: Role }
  manageableRoles: Role[]
}

type DialogState =
  | { kind: 'none' }
  | { kind: 'form'; user: UserSummary | null }
  | { kind: 'reset'; user: UserSummary }
  | { kind: 'status'; user: UserSummary }
  | { kind: 'delete'; user: UserSummary }
  | { kind: 'credentials'; title: string; email: string; password: string }

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))
const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'locked', label: 'Locked' },
]

export function DataAdminManager({ users, areas, actor, manageableRoles }: Props) {
  const router = useRouter()
  const notify = useToast()
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setDialog({ kind: 'none' })
    setError(null)
  }

  const manageable = (u: UserSummary) => canManageUser(actor.role, u.role)

  const stats = useMemo(() => {
    let active = 0
    let deactivated = 0
    let locked = 0
    for (const u of users) {
      if (u.status === 'deactivated') deactivated += 1
      else active += 1
      if (u.lockedUntil) locked += 1
    }
    return { total: users.length, active, deactivated, locked }
  }, [users])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false
      if (roleFilter && u.role !== roleFilter) return false
      if (statusFilter === 'active' && u.status !== 'active') return false
      if (statusFilter === 'deactivated' && u.status !== 'deactivated') return false
      if (statusFilter === 'locked' && !u.lockedUntil) return false
      return true
    })
  }, [users, search, roleFilter, statusFilter])

  const toggleStatus = async (u: UserSummary) => {
    setLoading(true)
    setError(null)
    try {
      const status = u.status === 'active' ? 'deactivated' : 'active'
      await apiFetch(`/api/users/${u.id}`, { method: 'PATCH', body: { status } })
      close()
      notify(`${u.name} ${status === 'active' ? 'reactivated' : 'deactivated'}`)
      router.refresh()
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const removeUser = async (u: UserSummary) => {
    setLoading(true)
    setError(null)
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' })
      close()
      notify(`${u.name} permanently deleted`)
      router.refresh()
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const hasFilters = Boolean(search.trim() || roleFilter || statusFilter)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-3.5">
          <p className="text-xs text-ink-muted">Total users</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3.5">
          <p className="text-xs text-ink-muted">Active</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-good">{stats.active}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3.5">
          <p className="text-xs text-ink-muted">Deactivated</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-bad">{stats.deactivated}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3.5">
          <p className="text-xs text-ink-muted">Locked</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#fbb315]">{stats.locked}</p>
        </div>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email…"
            aria-label="Search users"
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          <Select
            label="Role"
            layout="hidden-label"
            placeholder="All roles"
            value={roleFilter}
            options={ROLE_OPTIONS}
            onChange={setRoleFilter}
            className="w-40"
          />
          <Select
            label="Status"
            layout="hidden-label"
            placeholder="All statuses"
            value={statusFilter}
            options={STATUS_OPTIONS}
            onChange={setStatusFilter}
            className="w-40"
          />
          {hasFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch('')
                setRoleFilter('')
                setStatusFilter('')
              }}
            >
              Clear
            </Button>
          )}
          <Button variant="primary" className="ml-auto" onClick={() => setDialog({ kind: 'form', user: null })}>
            + New user
          </Button>
        </div>

        <DataTable<UserSummary>
          caption="User directory"
          rows={filtered}
          rowKey={(u) => u.id}
          emptyText={hasFilters ? 'No users match the current filters.' : 'No users found.'}
          columns={[
            {
              key: 'name',
              header: 'User',
              render: (u) => (
                <Link href={`/users/${u.id}`} className="hover:underline">
                  <span className={u.status === 'active' ? 'font-bold' : 'text-ink-muted line-through'}>{u.name}</span>
                  {u.id === actor.id && <span className="ml-1 text-xs text-ink-faint">(you)</span>}
                  <span className="block text-xs text-ink-muted">{u.email}</span>
                </Link>
              ),
            },
            { key: 'role', header: 'Role', render: (u) => <RoleBadge role={u.role} /> },
            {
              key: 'status',
              header: 'Status',
              render: (u) =>
                u.status === 'deactivated' ? (
                  <Badge tone="bad">Deactivated</Badge>
                ) : u.lockedUntil ? (
                  <Badge tone="warn" title="Too many failed sign-ins">Locked</Badge>
                ) : !u.hasPassword ? (
                  <Badge tone="warn">No password</Badge>
                ) : (
                  <Badge tone="good">Active</Badge>
                ),
            },
            {
              key: 'areas',
              header: 'Areas',
              render: (u) => <span className="text-ink-muted">{u.areaAccess ? u.areaAccess.join(', ') : 'All'}</span>,
            },
            {
              key: 'login',
              header: 'Last sign-in',
              render: (u) => <span className="whitespace-nowrap text-ink-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</span>,
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (u) =>
                manageable(u) ? (
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'form', user: u })}>
                      Edit
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'reset', user: u })}>
                      Reset password
                    </Button>
                    {u.id !== actor.id && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'status', user: u })}>
                          {u.status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => setDialog({ kind: 'delete', user: u })}>
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-ink-faint">Protected</span>
                ),
            },
          ]}
        />
      </Card>

      {dialog.kind === 'form' && (
        <AdminUserFormDialog
          open
          user={dialog.user}
          roles={dialog.user && !manageableRoles.includes(dialog.user.role) ? [dialog.user.role] : manageableRoles}
          areas={areas}
          isSelf={dialog.user?.id === actor.id}
          onClose={close}
          onSaved={({ mode, name, email, password }) => {
            router.refresh()
            if (mode === 'create' && password) {
              notify(`${name} created`)
              setDialog({ kind: 'credentials', title: `${name} created`, email, password })
            } else {
              close()
              notify(`${name} updated`)
            }
          }}
        />
      )}

      {dialog.kind === 'reset' && (
        <ResetPasswordDialog
          open
          user={dialog.user}
          isSelf={dialog.user.id === actor.id}
          onClose={close}
          onReset={(newPassword) => {
            const target = dialog.user
            router.refresh()
            notify(`Password reset for ${target.name}`)
            setDialog({ kind: 'credentials', title: `Password updated for ${target.name}`, email: target.email, password: newPassword })
          }}
        />
      )}

      {dialog.kind === 'status' && (
        <ConfirmDialog
          open
          title={dialog.user.status === 'active' ? `Deactivate ${dialog.user.name}?` : `Reactivate ${dialog.user.name}?`}
          confirmLabel={dialog.user.status === 'active' ? 'Deactivate' : 'Reactivate'}
          tone={dialog.user.status === 'active' ? 'danger' : 'primary'}
          loading={loading}
          error={error}
          onConfirm={() => toggleStatus(dialog.user)}
          onCancel={close}
        >
          {dialog.user.status === 'active'
            ? 'They are signed out immediately and cannot sign in. Their history (forecasts, comments, audit log) is kept.'
            : 'They can sign in again with their existing password.'}
        </ConfirmDialog>
      )}

      {dialog.kind === 'delete' && (
        <ConfirmDialog
          open
          title={`Permanently delete ${dialog.user.name}?`}
          confirmLabel="Delete user"
          tone="danger"
          loading={loading}
          error={error}
          onConfirm={() => removeUser(dialog.user)}
          onCancel={close}
        >
          <p>
            This permanently deletes <span className="font-bold text-ink">{dialog.user.name}</span> ({dialog.user.email}) from the database and ends all active sessions.
          </p>
          <p className="mt-2">
            This action cannot be undone. Existing forecasts, comments, and audit records are preserved without linking to this account.
          </p>
        </ConfirmDialog>
      )}

      {dialog.kind === 'credentials' && (
        <CredentialsDialog
          open
          title={dialog.title}
          email={dialog.email}
          password={dialog.password}
          onClose={close}
        />
      )}
    </div>
  )
}
