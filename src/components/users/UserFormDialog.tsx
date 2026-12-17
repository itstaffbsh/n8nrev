'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { Modal } from '@/components/ui/Modal'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { ROLE_LABELS, type Role } from '@/lib/auth/permissions'
import { createUserSchema, type UserSummary } from '@/lib/users/schemas'

const ROLE_HINT: Record<Role, string> = {
  super_admin: 'Everything, including system settings and data sync',
  admin: 'Dashboards, approve forecasts, manage Analysts and Viewers',
  analyst: 'Dashboards, create and adjust forecasts, comment',
  viewer: 'Read-only dashboards and forecasts',
}

interface Props {
  open: boolean
  user: UserSummary | null // null = create
  roles: Role[]
  areas: string[]
  isSelf: boolean
  onClose: () => void
  onSaved: (result: { setupPath?: string; name: string }) => void
}

export function UserFormDialog({ open, user, roles, areas, isSelf, onClose, onSaved }: Props) {
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? roles[roles.length - 1] ?? 'viewer')
  const [allAreas, setAllAreas] = useState(user ? user.areaAccess === null : true)
  const [selected, setSelected] = useState<string[]>(user?.areaAccess ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const toggleArea = (a: string) => setSelected((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]))

  const save = async () => {
    setFormError(null)
    const areaAccess = role === 'super_admin' || allAreas ? null : selected
    const check = createUserSchema.safeParse({ name, email, role, areaAccess })
    const next: Record<string, string> = {}
    if (!check.success) for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
    if (areaAccess && areaAccess.length === 0) next.areaAccess = 'Select at least one area, or All areas'
    setErrors(next)
    if (Object.keys(next).length) return

    setSaving(true)
    try {
      if (user) {
        await apiFetch(`/api/users/${user.id}`, { method: 'PATCH', body: { name, ...(isSelf ? {} : { role }), areaAccess } })
        onSaved({ name })
      } else {
        const result = await apiFetch<{ setupPath: string }>('/api/users', { method: 'POST', body: { name, email, role, areaAccess } })
        onSaved({ name, setupPath: result.setupPath })
      }
    } catch (e) {
      if (e instanceof ApiClientError) {
        setErrors(e.fieldErrors)
        if (!Object.keys(e.fieldErrors).length) setFormError(e.message)
      } else setFormError('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={user ? `Edit ${user.name}` : 'New user'}
      description={user ? undefined : 'The user receives a one-time link to set their own password.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={saving}>{user ? 'Save changes' : 'Create user'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
        <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} disabled={Boolean(user)} hint={user ? 'Email cannot be changed' : undefined} autoComplete="off" />

        <fieldset disabled={isSelf}>
          <legend className="mb-1 text-xs font-bold">Role{isSelf && <span className="font-normal text-ink-muted"> (you cannot change your own role)</span>}</legend>
          <div className="space-y-1.5">
            {roles.map((r) => (
              <label key={r} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-white/5">
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-0.5 accent-[#6d9eeb]" />
                <span>
                  {ROLE_LABELS[r]}
                  <span className="block text-xs text-ink-muted">{ROLE_HINT[r]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {role !== 'super_admin' && (
          <fieldset>
            <legend className="mb-1 text-xs font-bold">Area access</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={allAreas} onChange={(e) => setAllAreas(e.target.checked)} className="accent-[#6d9eeb]" />
              All areas (needed for forecasts)
            </label>
            {!allAreas && (
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border border-line p-2">
                {areas.map((a) => (
                  <label key={a} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selected.includes(a)} onChange={() => toggleArea(a)} className="accent-[#6d9eeb]" />
                    {a}
                  </label>
                ))}
              </div>
            )}
            {errors.areaAccess && <p className="mt-1 text-xs text-bad">{errors.areaAccess}</p>}
          </fieldset>
        )}
        {formError && <p role="alert" className="text-sm text-bad">{formError}</p>}
      </div>
    </Modal>
  )
}
