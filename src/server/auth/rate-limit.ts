import 'server-only'

/**
 * Simple fixed-window rate limiter kept in memory.
 * Good for a single server. With several servers, move the counters to a shared store
 * (PostgreSQL or Redis); see docs/SECURITY.md.
 */
interface Window {
  count: number
  resetAt: number
}

const store = globalThis as unknown as { __rateLimits?: Map<string, Window> }
const windows = (store.__rateLimits ??= new Map<string, Window>())

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now()
  if (windows.size > 10_000) {
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
  }
  let w = windows.get(key)
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowMs }
    windows.set(key, w)
  }
  w.count += 1
  return { allowed: w.count <= limit, retryAfterSeconds: Math.ceil((w.resetAt - now) / 1000) }
}

export function resetRateLimit(key: string): void {
  windows.delete(key)
}
