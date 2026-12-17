import type { Metadata } from 'next'
import { AuthCard } from '@/components/auth/AuthCard'
import { SetPasswordForm } from '@/components/auth/SetPasswordForm'
import { findPasswordToken } from '@/server/auth/tokens'
import { getDb } from '@/server/db/client'

export const metadata: Metadata = { title: 'Set password', referrer: 'no-referrer' }

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).token
  const token = typeof raw === 'string' && raw.length >= 20 && raw.length <= 100 ? raw : null
  const info = token ? await findPasswordToken(await getDb(), token) : null

  if (!token || !info) {
    return (
      <AuthCard title="Link not valid" subtitle="This link is invalid, already used, or has expired.">
        <p className="text-sm text-ink-muted">Ask an administrator for a new link.</p>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={info.purpose === 'invite' ? `Welcome, ${info.name}` : 'Choose a new password'}
      subtitle={info.purpose === 'invite' ? `Set a password for ${info.email} to finish setting up your account.` : `For ${info.email}. You will be signed out on all devices.`}
    >
      <SetPasswordForm token={token} />
    </AuthCard>
  )
}
