import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthCard } from '@/components/auth/AuthCard'
import { LoginForm } from '@/components/auth/LoginForm'
import { safeNextPath } from '@/lib/safe-redirect'
import { getCurrentUser } from '@/server/auth/session'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNextPath((await searchParams).next)
  if (await getCurrentUser()) redirect(next)
  return (
    <AuthCard title="Sign in" subtitle="Villa performance & forecasting">
      <LoginForm next={next} />
    </AuthCard>
  )
}
