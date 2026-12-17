import 'server-only'
import { createHash, randomBytes } from 'node:crypto'

/** 256-bit random token, URL safe. Used for session cookies and one-time password links. */
export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Tokens are stored only as SHA-256 hashes, so a database leak does not expose live sessions. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
