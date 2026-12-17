/**
 * Browser-side helper for calling our JSON API. Always sends JSON (the server rejects other
 * content types on changes, part of the CSRF protection) and turns error responses into
 * ApiClientError with per-field messages for forms.
 */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message)
  }
}

export async function apiFetch<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const response = await fetch(path, {
    method,
    headers: method === 'GET' ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(options.body ?? {}),
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const data: unknown = await response.json().catch(() => ({}))
  if (!response.ok) {
    const body = data as { error?: string; details?: unknown }
    const fieldErrors: Record<string, string> = {}
    if (Array.isArray(body.details)) {
      for (const d of body.details as { field?: string; message?: string }[]) {
        if (d.field && d.message && !fieldErrors[d.field]) fieldErrors[d.field] = d.message
      }
    }
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      // Session expired: full page load so no stale client state survives.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
    }
    throw new ApiClientError(response.status, body.error ?? 'Something went wrong. Please try again.', fieldErrors)
  }
  return data as T
}
