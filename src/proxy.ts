import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE } from '@/lib/auth/cookie'

/**
 * Runs before every page and API request:
 * 1. Content Security Policy with a fresh random nonce per request. Only scripts carrying the
 *    nonce run, which blocks injected scripts (XSS) without allowing 'unsafe-inline'.
 * 2. Fast sign-in gate: without a session cookie, pages redirect to /login and APIs return 401.
 *    This is only a first filter. Every page and API still fully validates the session and the
 *    user's role on the server.
 */

const PUBLIC_PATHS = ['/login', '/reset-password', '/api/auth/login', '/api/auth/password', '/api/integrations/pricelabs/scheduled']
const isDev = process.env.NODE_ENV !== 'production'

function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Inline style attributes (used by the chart library) cannot carry a nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ')
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  if (!isPublic && !request.cookies.has(SESSION_COOKIE)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Please sign in' }, { status: 401 })
    }
    const login = new URL('/login', request.url)
    if (pathname !== '/') login.searchParams.set('next', `${pathname}${search}`)
    return NextResponse.redirect(login)
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = contentSecurityPolicy(nonce)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)',
      missing: [{ type: 'header', key: 'next-router-prefetch' }],
    },
  ],
}
