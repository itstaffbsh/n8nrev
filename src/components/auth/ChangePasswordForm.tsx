'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { passwordSchema, PASSWORD_MIN_LENGTH } from '@/lib/auth/password-policy'

export function ChangePasswordForm() {
  const notify = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const check = passwordSchema.safeParse(next)
    const errs: Record<string, string> = {}
    if (!current) errs.currentPassword = 'Enter your current password'
    if (!check.success) errs.newPassword = check.error.issues[0]!.message
    if (next !== confirm) errs.confirm = 'Passwords do not match'
    setErrors(errs)
    if (Object.keys(errs).length) return

    setSaving(true)
    try {
      await apiFetch('/api/account/password', { method: 'POST', body: { currentPassword: current, newPassword: next } })
      setCurrent('')
      setNext('')
      setConfirm('')
      notify('Password changed. Other devices have been signed out.')
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors)
      else notify(err instanceof ApiClientError ? err.message : 'Could not change the password', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="max-w-sm space-y-4" noValidate>
      <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
      <TextField label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.newPassword} hint={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and a number or symbol.`} />
      <TextField label="Repeat new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      <Button type="submit" variant="primary" loading={saving}>Change password</Button>
    </form>
  )
}
