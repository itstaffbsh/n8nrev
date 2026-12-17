'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Badge, RoleBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/ui/DataTable'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { canManageUser, type Role } from '@/lib/auth/permissions'
import type { UserSummary } from '@/lib/users/schemas'
import { formatDateTime } from '@/lib/format'
import { LinkDialog } from './LinkDialog'
import { UserFormDialog } from './UserFormDialog'

interface Props {
  users: UserSummary[]
  areas: string[]
  actor: { id: string; role: Role }
  canManage: boolean
  manageableRoles: Role[]
}

type State =
  | { kind: 'none' }
  | { kind: 'form'; user: UserSummary | null }
  | { kind: 'status'; user: UserSummary }
  | { kind: 'reset'; user: UserSummary }
  | { kind: 'link'; title: string; path: string; hours: number }

export function UsersManager({ users, areas, actor, canManage, manageableRoles }: Props) {
  const router = useRouter()
  const notify = useToast()
  const [state, setState] = useState<State>({ kind: 'none' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    setState({ kind: 'none' })
    setError(null)
  }
  const manageable = (u: UserSummary) => canManage && canManageUser(actor.role, u.role)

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

  const resetLink = async (u: UserSummary) => {
    setLoading(true)
    setError(null)
    try {
      const r = await apiFetch<{ setupPath: string; expiresInHours: number; purpose: string }>(`/api/users/${u.id}/reset-link`, { method: 'POST' })
      setState({ kind: 'link', title: r.purpose === 'invite' ? `New setup link for ${u.name}` : `Password reset link for ${u.name}`, path: r.setupPath, hours: r.expiresInHours })
      router.refresh()
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {canManage && (
        <div className="mb-4 flex justify-end">
          <Button variant="primary" onClick={() => setState({ kind: 'form', user: null })}>New user</Button>
        </div>
      )}
      <DataTable<UserSummary>
        caption="Users"
        rows={users}
        rowKey={(u) => u.id}
        columns={[
          {
            key: 'name',
            header: 'Name',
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
              u.status === 'deactivated' ? <Badge tone="bad">Deactivated</Badge>
                : u.lockedUntil ? <Badge tone="warn" title="Too many failed sign-ins">Locked</Badge>
                : !u.hasPassword ? <Badge tone="warn">Invited</Badge>
                : <Badge tone="good">Active</Badge>,
          },
          { key: 'areas', header: 'Areas', render: (u) => <span className="text-ink-muted">{u.areaAccess ? u.areaAccess.join(', ') : 'All'}</span> },
          { key: 'login', header: 'Last sign-in', render: (u) => <span className="text-ink-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</span> },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (u) =>
              manageable(u) ? (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setState({ kind: 'form', user: u })}>Edit</Button>
                  {u.status === 'active' && <Button size="sm" variant="ghost" onClick={() => setState({ kind: 'reset', user: u })}>{u.hasPassword ? 'Reset password' : 'New setup link'}</Button>}
                  {u.id !== actor.id && (
                    <Button size="sm" variant="ghost" onClick={() => setState({ kind: 'status', user: u })}>{u.status === 'active' ? 'Deactivate' : 'Reactivate'}</Button>
                  )}
                </div>
              ) : null,
          },
        ]}
      />

      {state.kind === 'form' && (
        <UserFormDialog
          open
          user={state.user}
          roles={state.user && !manageableRoles.includes(state.user.role) ? [state.user.role] : manageableRoles}
          areas={areas}
          isSelf={state.user?.id === actor.id}
          onClose={close}
          onSaved={({ setupPath, name }) => {
            router.refresh()
            if (setupPath) setState({ kind: 'link', title: `${name} created: send the setup link`, path: setupPath, hours: 72 })
            else {
              close()
              notify(`${name} updated`)
            }
          }}
        />
      )}
      {state.kind === 'status' && (
        <ConfirmDialog
          open
          title={state.user.status === 'active' ? `Deactivate ${state.user.name}?` : `Reactivate ${state.user.name}?`}
          confirmLabel={state.user.status === 'active' ? 'Deactivate' : 'Reactivate'}
          tone={state.user.status === 'active' ? 'danger' : 'primary'}
          loading={loading}
          error={error}
          onConfirm={() => toggleStatus(state.user)}
          onCancel={close}
        >
          {state.user.status === 'active'
            ? 'They are signed out immediately and cannot sign in. Their history (forecasts, comments, audit log) is kept.'
            : 'They can sign in again with their existing password.'}
        </ConfirmDialog>
      )}
      {state.kind === 'reset' && (
        <ConfirmDialog open title={`Create a password link for ${state.user.name}?`} confirmLabel="Create link" loading={loading} error={error} onConfirm={() => resetLink(state.user)} onCancel={close}>
          Any earlier link stops working. Their current password keeps working until they use the new link.
        </ConfirmDialog>
      )}
      {state.kind === 'link' && <LinkDialog open title={state.title} path={state.path} hours={state.hours} onClose={close} />}
    </>
  )
}
