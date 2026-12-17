'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/FormField'
import { apiFetch, ApiClientError } from '@/lib/api-client'

/**
 * Values are read from the form when it is submitted, not tracked while typing. That way browser
 * autofill and password managers (which fill fields without telling the page) always work, and the
 * button is never stuck disabled.
 */
export function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    if (!email || !password) {
      setError('Enter your email and password.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } })
      // Full navigation so the new session cookie is used for everything from here.
      window.location.assign(next)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not sign in. Please try again.')
      const field = form.elements.namedItem('password')
      if (field instanceof HTMLInputElement) {
        field.value = ''
        field.focus()
      }
      setLoading(false)
    }
  }

  return (
    // method="post": if the page's scripts haven't loaded, a native submit never puts the password in the URL.
    <form onSubmit={submit} method="post" className="space-y-4" noValidate>
      <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <Button type="submit" variant="primary" className="w-full" loading={loading}>
        Sign in
      </Button>
      <p className="text-xs text-ink-muted">Forgot your password? Ask an administrator for a reset link.</p>
    </form>
  )
}
