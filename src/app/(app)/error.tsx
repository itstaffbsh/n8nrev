'use client'

/** Shown when a page fails to render. Details stay in the server log, not on screen. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-muted">The page could not be loaded. Please try again.</p>
      <button type="button" onClick={reset} className="mt-5 rounded-md bg-accent-strong px-4 py-1.5 text-sm font-bold text-black">
        Try again
      </button>
    </div>
  )
}
