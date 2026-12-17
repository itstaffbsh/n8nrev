import { describe, expect, it } from 'vitest'
import { ROLES, can, canManageUser, manageableRoles } from '@/lib/auth/permissions'
import { passwordSchema } from '@/lib/auth/password-policy'
import { safeNextPath } from '@/lib/safe-redirect'
import { hashPassword, verifyPassword } from '@/server/auth/password'
import { hashToken, newToken } from '@/server/auth/crypto'
import { rateLimit } from '@/server/auth/rate-limit'

describe('permission matrix', () => {
  it.each([
    ['viewer', 'dashboard:view', true],
    ['viewer', 'forecast:edit', false],
    ['analyst', 'forecast:edit', true],
    ['analyst', 'forecast:approve', false],
    ['analyst', 'users:view', false],
    ['admin', 'forecast:approve', true],
    ['admin', 'users:manage', true],
    ['admin', 'integrations:manage', false],
    ['super_admin', 'integrations:manage', true],
  ] as const)('%s / %s -> %s', (role, permission, expected) => {
    expect(can(role, permission)).toBe(expected)
  })

  it('only super admins manage admins and super admins', () => {
    expect(manageableRoles('super_admin')).toEqual([...ROLES])
    expect(canManageUser('admin', 'analyst')).toBe(true)
    expect(canManageUser('admin', 'admin')).toBe(false)
    expect(canManageUser('admin', 'super_admin')).toBe(false)
    expect(manageableRoles('analyst')).toEqual([])
  })
})

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const a = await hashPassword('Correct-horse-9')
    const b = await hashPassword('Correct-horse-9')
    expect(a).not.toBe(b)
    expect(a).not.toContain('Correct-horse-9')
    expect(await verifyPassword('Correct-horse-9', a)).toBe(true)
    expect(await verifyPassword('correct-horse-9', a)).toBe(false)
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false)
  })

  it('enforces the password policy', () => {
    expect(passwordSchema.safeParse('Villa-2026!').success).toBe(true)
    expect(passwordSchema.safeParse('short1').success).toBe(false)
    expect(passwordSchema.safeParse('onlyletterslong').success).toBe(false)
    expect(passwordSchema.safeParse('password123').success).toBe(false)
  })
})

describe('tokens', () => {
  it('are random and stored only as a hash', () => {
    const t = newToken()
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newToken()).not.toBe(t)
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(t)).toBe(hashToken(t))
  })
})

describe('rateLimit', () => {
  it('blocks after the limit within the window', () => {
    const key = `test:${Math.random()}`
    for (let i = 0; i < 3; i += 1) expect(rateLimit(key, 3, 60_000).allowed).toBe(true)
    expect(rateLimit(key, 3, 60_000).allowed).toBe(false)
  })
})

describe('safeNextPath', () => {
  it.each([
    ['/forecast', '/forecast'],
    ['//evil.example', '/dashboard'],
    ['https://evil.example', '/dashboard'],
    ['/\\evil.example', '/dashboard'],
    [undefined, '/dashboard'],
  ])('%s -> %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })
})
