import type { ReactNode } from 'react'

/** Centered card used by the sign-in and set-password pages. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2">
          <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-md bg-accent-strong font-bold text-black">V</span>
          <span className="text-sm font-bold">Villa Performance</span>
        </div>
        <div className="rounded-2xl border border-accent-strong/60 bg-surface p-6">
          <h1 className="text-lg font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </main>
  )
}
