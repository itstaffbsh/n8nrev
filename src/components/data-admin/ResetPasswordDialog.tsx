'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { Modal } from '@/components/ui/Modal'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { PASSWORD_MIN_LENGTH, passwordSchema } from '@/lib/auth/password-policy'
import type { UserSummary } from '@/lib/users/schemas'
import { generateStrongPassword } from './password-generator'

interface Props {
  open: boolean
  user: UserSummary
  isSelf: boolean
  onClose: () => void
  onReset: (newPassword: string) => void
}

export function ResetPasswordDialog({ open, user, isSelf, onClose, onReset }: Props) {
  const passwordId = useId()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleGenerate = () => {
    const generated = generateStrongPassword()
    setPassword(generated)
    setConfirm(generated)
    setShow(true)
    setErrors({})
  }

  const submit = async () => {
    setFormError(null)
    const next: Record<string, string> = {}
    const check = passwordSchema.safeParse(password)
    if (!check.success) next.password = check.error.issues[0]?.message ?? 'Invalid password'
    const emailLocal = user.email.split('@')[0]?.toLowerCase() ?? ''
    if (!next.password && emailLocal && password.toLowerCase().includes(emailLocal)) {
      next.password = 'Do not use the email name in the password'
    }
    if (password !== confirm) next.confirm = 'Passwords do not match'
    setErrors(next)
    if (Object.keys(next).length) return

    setSaving(true)
    try {
      await apiFetch(`/api/users/${user.id}/password`, { method: 'POST', body: { password } })
      onReset(password)
    } catch (e) {
      if (e instanceof ApiClientError) {
        setErrors(e.fieldErrors)
        if (!Object.keys(e.fieldErrors).length) setFormError(e.message)
      } else {
        setFormError('Could not reset password. Please try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Reset password for ${user.name}`}
      description={
        isSelf
          ? 'Updates your password and signs out your other sessions.'
          : 'Sets a new password immediately, clears any login lockout, and signs this user out of all active sessions.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={submit} loading={saving}>Update password</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
          <span className="font-bold text-ink">{user.name}</span>
          <span className="block text-ink-muted">{user.email}</span>
          {user.lockedUntil && <span className="mt-1 block text-[#fbb315]">Account is currently locked — resetting password will unlock it.</span>}
        </div>

        <div>
          <label htmlFor={passwordId} className="mb-1 block text-xs font-bold text-ink">New password</label>
          <div className="flex items-center gap-2">
            <input
              id={passwordId}
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password ? true : undefined}
              placeholder={`Min ${PASSWORD_MIN_LENGTH} chars`}
              autoComplete="new-password"
              className={`h-9 min-w-0 flex-1 rounded-lg border bg-surface-2 px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 ${errors.password ? 'border-bad' : 'border-line-strong'}`}
            />
            <Button size="sm" variant="secondary" className="h-9 shrink-0" onClick={() => setShow((v) => !v)}>
              {show ? 'Hide' : 'Show'}
            </Button>
            <Button size="sm" variant="secondary" className="h-9 shrink-0" onClick={handleGenerate}>
              Generate
            </Button>
          </div>
          <p className={`mt-1 text-xs ${errors.password ? 'text-bad' : 'text-ink-muted'}`}>
            {errors.password ?? `At least ${PASSWORD_MIN_LENGTH} characters, letters plus a number or symbol.`}
          </p>
        </div>

        <TextField
          label="Confirm new password"
          type={show ? 'text' : 'password'}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
          autoComplete="new-password"
        />

        {formError && <p role="alert" className="text-sm text-bad">{formError}</p>}
      </div>
    </Modal>
  )
}
