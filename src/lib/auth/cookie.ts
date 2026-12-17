/**
 * Session cookie name. "__Host-" (production, HTTPS) makes the browser reject the cookie unless
 * it is Secure, host-only and Path=/. Plain HTTP on localhost cannot use that prefix.
 */
export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-vp_session' : 'vp_session'
