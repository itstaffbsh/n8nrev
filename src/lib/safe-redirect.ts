/** Only allow redirects to our own pages (prevents open-redirect phishing via ?next=). */
export function safeNextPath(value: string | string[] | undefined, fallback = '/dashboard'): string {
  const next = Array.isArray(value) ? value[0] : value
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.length > 500) return fallback
  if (next.startsWith('/login') || next.startsWith('/reset-password') || next.startsWith('/api/')) return fallback
  return next
}
