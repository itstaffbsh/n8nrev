import Link from 'next/link'
import { requireUser } from '@/server/auth/session'

export default async function AccessDeniedPage() {
  await requireUser()
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-bold">No access</h1>
      <p className="mt-2 text-sm text-ink-muted">Your role does not include this page. Ask an administrator if you need access.</p>
      <Link href="/dashboard" className="mt-5 inline-block text-sm text-accent hover:underline">Back to dashboard</Link>
    </div>
  )
}
