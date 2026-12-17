import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { ZodError, type ZodType } from 'zod'
import { can, type Permission } from '@/lib/auth/permissions'
import { rateLimit } from '@/server/auth/rate-limit'
import { SESSION_COOKIE, validateSessionToken, type SessionUser } from '@/server/auth/session'
import { getDb, type Db } from '@/server/db/client'

/**
 * Wrapper for every protected API route. In one place it enforces:
 * - CSRF protection on changes: same-origin `Origin` header + JSON content type
 * - authentication (valid session) and authorization (role permission)
 * - optional per-user rate limiting
 * - consistent JSON errors that never leak internals
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
  }
}

export interface ApiContext<P> {
  request: NextRequest
  db: Db
  user: SessionUser
  params: P
  ip: string | null
}

interface Options {
  permission?: Permission
  /** Requests per minute per user for this route. */
  rateLimitPerMinute?: number
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function clientIp(request: NextRequest): string | null {
  // Only meaningful behind a trusted reverse proxy that sets this header (see docs/SECURITY.md).
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || null
}

/** Rejects cross-site requests: the browser always sends Origin on fetch/POST. */
export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host) throw new ApiError(403, 'Cross-site request blocked')
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    throw new ApiError(403, 'Cross-site request blocked')
  }
  if (originHost !== host) throw new ApiError(403, 'Cross-site request blocked')
  const type = request.headers.get('content-type') ?? ''
  if (request.method !== 'DELETE' && !type.startsWith('application/json')) throw new ApiError(415, 'Expected a JSON body')
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message, ...(error.details ? { details: error.details } : {}) }, { status: error.status })
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Please check the highlighted fields', details: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) },
      { status: 400 },
    )
  }
  console.error('[api] unexpected error', error)
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}

export async function readJson<T>(request: NextRequest, schema: ZodType<T>): Promise<T> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new ApiError(400, 'Invalid JSON body')
  }
  return schema.parse(body)
}

type RouteContext<P> = { params: Promise<P> }

export function withApi<P = Record<string, never>>(options: Options, handler: (ctx: ApiContext<P>) => Promise<Response>) {
  return async (request: NextRequest, route: RouteContext<P>): Promise<Response> => {
    try {
      if (!SAFE_METHODS.has(request.method)) assertSameOrigin(request)

      const db = await getDb()
      const user = await validateSessionToken(db, request.cookies.get(SESSION_COOKIE)?.value)
      if (!user) throw new ApiError(401, 'Please sign in again')
      if (options.permission && !can(user.role, options.permission)) throw new ApiError(403, 'You do not have permission to do this')

      if (options.rateLimitPerMinute) {
        const limit = rateLimit(`api:${request.nextUrl.pathname}:${user.id}`, options.rateLimitPerMinute, 60_000)
        if (!limit.allowed) throw new ApiError(429, `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.`)
      }

      const response = await handler({ request, db, user, params: await route.params, ip: clientIp(request) })
      response.headers.set('Cache-Control', 'private, no-store')
      return response
    } catch (error) {
      return errorResponse(error)
    }
  }
}
