'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { passwordSchema, PASSWORD_MIN_LENGTH } from '@/lib/auth/password-policy'

export function SetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const check = passwordSchema.safeParse(password)
    const next: Record<string, string> = {}
    if (!check.success) next.password = check.error.issues[0]!.message
    if (password !== confirm) next.confirm = 'Passwords do not match'
    setErrors(next)
    if (Object.keys(next).length) return

    setLoading(true)
    try {
      await apiFetch('/api/auth/password', { method: 'POST', body: { token, password } })
      setDone(true)
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fieldErrors)
        if (!Object.keys(err.fieldErrors).length) setFormError(err.message)
      } else setFormError('Could not save the password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm text-good">✓ Password saved. You can sign in now.</p>
        <a href="/login" className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-accent-strong text-sm font-bold text-black">Go to sign in</a>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        hint={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and a number or symbol.`}
      />
      <TextField label="Repeat password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      {formError && <p role="alert" className="text-sm text-bad">{formError}</p>}
      <Button type="submit" variant="primary" className="w-full" loading={loading}>Save password</Button>
    </form>
  )
}
