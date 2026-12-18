'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { Modal } from '@/components/ui/Modal'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { PASSWORD_MIN_LENGTH } from '@/lib/auth/password-policy'
import { ROLE_LABELS, type Role } from '@/lib/auth/permissions'
import { createUserSchema, updateUserSchema, type UserSummary } from '@/lib/users/schemas'
import { generateStrongPassword } from './password-generator'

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
  onSaved: (result: { mode: 'create' | 'edit'; name: string; email: string; password?: string }) => void
}

export function AdminUserFormDialog({ open, user, roles, areas, isSelf, onClose, onSaved }: Props) {
  const passwordId = useId()
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [role, setRole] = useState<Role>(user?.role ?? roles[roles.length - 1] ?? 'viewer')
  const [allAreas, setAllAreas] = useState(user ? user.areaAccess === null : true)
  const [selected, setSelected] = useState<string[]>(user?.areaAccess ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const toggleArea = (a: string) => setSelected((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]))

  const handleGenerate = () => {
    setPassword(generateStrongPassword())
    setShowPassword(true)
    setErrors((prev) => {
      const next = { ...prev }
      delete next.password
      return next
    })
  }

  const save = async () => {
    setFormError(null)
    const areaAccess = role === 'super_admin' || allAreas ? null : selected
    const next: Record<string, string> = {}

    if (user) {
      const payload = { name, email, ...(isSelf ? {} : { role }), areaAccess }
      const check = updateUserSchema.safeParse(payload)
      if (!check.success) for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
      if (areaAccess && areaAccess.length === 0) next.areaAccess = 'Select at least one area, or All areas'
      setErrors(next)
      if (Object.keys(next).length) return

      setSaving(true)
      try {
        const updated = await apiFetch<{ user: UserSummary }>(`/api/users/${user.id}`, { method: 'PATCH', body: payload })
        onSaved({ mode: 'edit', name: updated.user.name, email: updated.user.email })
      } catch (e) {
        if (e instanceof ApiClientError) {
          setErrors(e.fieldErrors)
          if (!Object.keys(e.fieldErrors).length) setFormError(e.message)
        } else setFormError('Could not save. Please try again.')
      } finally {
        setSaving(false)
      }
      return
    }

    // Create mode: password is required directly in /data-admin
    const trimmedEmail = email.trim().toLowerCase()
    const check = createUserSchema.safeParse({ name, email: trimmedEmail, role, areaAccess, password })
    if (!check.success) for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
    if (!password) next.password = `Use at least ${PASSWORD_MIN_LENGTH} characters`
    const emailLocal = trimmedEmail.split('@')[0] ?? ''
    if (!next.password && emailLocal && password.toLowerCase().includes(emailLocal)) {
      next.password = 'Do not use the email name in the password'
    }
    if (areaAccess && areaAccess.length === 0) next.areaAccess = 'Select at least one area, or All areas'
    setErrors(next)
    if (Object.keys(next).length) return

    setSaving(true)
    try {
      await apiFetch('/api/users', { method: 'POST', body: { name, email: trimmedEmail, role, areaAccess, password } })
      onSaved({ mode: 'create', name: name.trim(), email: trimmedEmail, password })
    } catch (e) {
      if (e instanceof ApiClientError) {
        setErrors(e.fieldErrors)
        if (!Object.keys(e.fieldErrors).length) setFormError(e.message)
      } else setFormError('Could not create user. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={user ? `Edit ${user.name}` : 'Create new user'}
      description={user ? 'Update profile, email, role, or area access.' : 'Set an initial password directly so the user can sign in right away.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={saving}>{user ? 'Save changes' : 'Create user'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          hint={user ? 'Changing email signs the user out of other devices.' : undefined}
          autoComplete="off"
        />

        {!user && (
          <div>
            <label htmlFor={passwordId} className="mb-1 block text-xs font-bold text-ink">Initial password</label>
            <div className="flex items-center gap-2">
              <input
                id={passwordId}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errors.password ? true : undefined}
                placeholder={`Min ${PASSWORD_MIN_LENGTH} chars (letters + number/symbol)`}
                autoComplete="new-password"
                className={`h-9 min-w-0 flex-1 rounded-lg border bg-surface-2 px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 ${errors.password ? 'border-bad' : 'border-line-strong'}`}
              />
              <Button size="sm" variant="secondary" className="h-9 shrink-0" onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? 'Hide' : 'Show'}
              </Button>
              <Button size="sm" variant="secondary" className="h-9 shrink-0" onClick={handleGenerate}>
                Generate
              </Button>
            </div>
            <p className={`mt-1 text-xs ${errors.password ? 'text-bad' : 'text-ink-muted'}`}>
              {errors.password ?? `At least ${PASSWORD_MIN_LENGTH} characters with letters and a number or symbol.`}
            </p>
          </div>
        )}

        <fieldset disabled={isSelf}>
          <legend className="mb-1 text-xs font-bold">
            Role{isSelf && <span className="font-normal text-ink-muted"> (you cannot change your own role)</span>}
          </legend>
          <div className="space-y-1.5">
            {roles.map((r) => (
              <label key={r} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-white/5">
                <input type="radio" name="admin-role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-0.5 accent-[#6d9eeb]" />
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
