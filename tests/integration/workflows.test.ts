import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { editValuesSchema } from '@/lib/forecast/schemas'
import type { ForecastValues } from '@/lib/forecast/types'
import type { SessionUser } from '@/server/auth/session'
import { createSession, validateSessionToken } from '@/server/auth/session'
import { verifyPassword } from '@/server/auth/password'
import { readPerformanceData } from '@/server/data/repository'
import { openDatabase, type Db } from '@/server/db/client'
import { applyWorkflowAction, changeValues, generateForecast } from '@/server/forecast/service'
import { runPriceLabsSync } from '@/server/integrations/pricelabs/sync'
import { createUser, deleteUser, getUser, resetUserPassword, updateUser } from '@/server/users/service'

/**
 * End-to-end business rules against a real (in-memory) PostgreSQL: the same migrations and
 * seed data as the app, with no mocks of our own code.
 */

let db: Db
const users: Record<string, SessionUser> = {}

async function expectApiError(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toMatchObject({ status })
}

async function forecastRow(id: string) {
  const [row] = await db.query<{ status: string; current: string; approved: string | null; system: ForecastValues }>(
    `SELECT status, current_revision_id AS current, approved_revision_id AS approved, system_values AS system FROM forecasts WHERE id = $1`,
    [id],
  )
  return row!
}

beforeAll(async () => {
  db = await openDatabase({ memory: true })
  const rows = await db.query<Omit<SessionUser, 'sessionId'>>(`SELECT id, email, name, role, area_access AS "areaAccess" FROM users`)
  for (const u of rows) users[u.email.split('@')[0]!] = { ...u, sessionId: 'test' }
})

afterAll(async () => {
  await db?.close()
})

describe('seed', () => {
  it('creates villas, demo users and forecasts in every status', async () => {
    const [{ n }] = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM villas`)) as [{ n: number }]
    expect(n).toBeGreaterThan(50)
    expect(Object.keys(users)).toHaveLength(7)
    const statuses = (await db.query<{ status: string }>(`SELECT status FROM forecasts ORDER BY target_month`)).map((r) => r.status)
    expect(statuses).toEqual(['approved', 'approved', 'overridden', 'under_review'])
  })
})

describe('forecast workflow', () => {
  let id: string

  it('generates the upcoming month as a draft with the system forecast as revision 1', async () => {
    const perf = { asOf: '2026-12-10', ...(await readPerformanceData(db)) }
    await expectApiError(generateForecast(db, users.analyst!, '2027-02-01', null, { perf }), 400)
    id = (await generateForecast(db, users.analyst!, '2027-01-01', null, { perf })).id
    await expectApiError(generateForecast(db, users.analyst!, '2027-01-01', null, { perf }), 409)
    const f = await forecastRow(id)
    expect(f.status).toBe('draft')
    const revs = await db.query<{ kind: string; reason: string | null }>(`SELECT kind, reason FROM forecast_revisions WHERE forecast_id = $1`, [id])
    expect(revs).toEqual([{ kind: 'system', reason: null }])
  })

  it('requires a reason for every adjustment', () => {
    const base = { roomNights: 900, adr: 3_000_000, reservations: 250, expectedRevisionId: crypto.randomUUID() }
    expect(editValuesSchema.safeParse({ ...base, reason: 'too short' }).success).toBe(false)
    expect(editValuesSchema.safeParse({ ...base, reason: 'Nyepi week demand is higher' }).success).toBe(true)
  })

  it('adjusts a draft as a new revision and rejects stale edits', async () => {
    const before = await forecastRow(id)
    const input = { roomNights: 900, adr: 3_000_000, reservations: 250, reason: 'Wedding group confirmed for 2 villas', expectedRevisionId: before.current }
    await changeValues(db, users.analyst!, id, input, 'adjust', null)
    // Someone else edits based on the old revision -> conflict, nothing saved.
    await expectApiError(changeValues(db, users.analyst2!, id, { ...input, roomNights: 950 }, 'adjust', null), 409)
    const after = await forecastRow(id)
    expect(after.current).not.toBe(before.current)
    expect(after.system).toEqual(before.system) // the system forecast is never overwritten
  })

  it('enforces submit -> approve with separation of duties', async () => {
    let f = await forecastRow(id)
    // A draft cannot be approved; permission is checked before status.
    await expectApiError(applyWorkflowAction(db, users.superadmin!, id, { action: 'approve', expectedRevisionId: f.current }, null), 409)
    await expectApiError(applyWorkflowAction(db, users.viewer!, id, { action: 'submit', expectedRevisionId: f.current }, null), 403)
    await applyWorkflowAction(db, users.admin!, id, { action: 'submit', expectedRevisionId: f.current }, null)
    await expectApiError(applyWorkflowAction(db, users.analyst!, id, { action: 'approve', expectedRevisionId: f.current }, null), 403)
    await expectApiError(applyWorkflowAction(db, users.admin!, id, { action: 'approve', expectedRevisionId: f.current }, null), 403) // own submission
    // Under review: values are frozen.
    await expectApiError(changeValues(db, users.analyst!, id, { roomNights: 1, adr: 1, reservations: 1, reason: 'Should not be allowed', expectedRevisionId: f.current }, 'adjust', null), 409)
    await applyWorkflowAction(db, users.admin!, id, { action: 'return', note: 'Check the ADR against PriceLabs', expectedRevisionId: f.current }, null)
    expect((await forecastRow(id)).status).toBe('draft')
    await applyWorkflowAction(db, users.analyst!, id, { action: 'submit', expectedRevisionId: f.current }, null)
    await applyWorkflowAction(db, users.admin!, id, { action: 'approve', expectedRevisionId: f.current }, null)
    f = await forecastRow(id)
    expect(f.status).toBe('approved')
    expect(f.approved).toBe(f.current)
  })

  it('overrides an approved forecast only by an approver, keeping the approved version', async () => {
    const f = await forecastRow(id)
    const input = { roomNights: 850, adr: 2_900_000, reservations: 240, reason: 'Airline route cancelled, demand softer', expectedRevisionId: f.current }
    await expectApiError(changeValues(db, users.analyst!, id, input, 'override', null), 403)
    await expectApiError(changeValues(db, users.admin!, id, input, 'adjust', null), 409)
    await changeValues(db, users.admin!, id, input, 'override', null)
    const after = await forecastRow(id)
    expect(after.status).toBe('overridden')
    expect(after.approved).toBe(f.current)
    expect(after.current).not.toBe(f.current)
    const revs = await db.query<{ kind: string }>(`SELECT kind FROM forecast_revisions WHERE forecast_id = $1 ORDER BY revision_no`, [id])
    expect(revs.map((r) => r.kind)).toEqual(['system', 'adjustment', 'override'])
  })

  it('writes every step to the audit log with the reason', async () => {
    const rows = await db.query<{ action: string; details: { reason?: string } }>(
      `SELECT action, details FROM audit_log WHERE target_id = $1 ORDER BY id`,
      [id],
    )
    expect(rows.map((r) => r.action)).toEqual([
      'forecast.generated', 'forecast.adjusted', 'forecast.submitted', 'forecast.returned', 'forecast.submitted', 'forecast.approved', 'forecast.overridden',
    ])
    expect(rows.at(-1)!.details.reason).toBe('Airline route cancelled, demand softer')
  })
})

describe('user management', () => {
  it('lets admins create analysts but not admins, and returns a one-time setup link', async () => {
    await expectApiError(createUser(db, users.admin!, { email: 'new.admin@example.com', name: 'New Admin', role: 'admin', areaAccess: null }, null), 403)
    const created = await createUser(db, users.admin!, { email: 'new.analyst@example.com', name: 'New Analyst', role: 'analyst', areaAccess: ['Ubud'] }, null)
    expect(created.setupPath).toMatch(/^\/reset-password\?token=[\w-]{43}$/)
    await expectApiError(createUser(db, users.admin!, { email: 'new.analyst@example.com', name: 'Dup', role: 'viewer', areaAccess: null }, null), 409)
    await expectApiError(createUser(db, users.admin!, { email: 'x@example.com', name: 'X', role: 'viewer', areaAccess: ['Atlantis'] }, null), 400)
  })

  it('protects the last super admin and blocks self-demotion', async () => {
    const sa = users.superadmin!
    await expectApiError(updateUser(db, sa, sa.id, { role: 'admin' }, null), 400)
    await expectApiError(updateUser(db, sa, sa.id, { status: 'deactivated' }, null), 400)
  })

  it('ends a user’s sessions when they are deactivated', async () => {
    const viewer = users.viewer!
    const token = await createSession(db, viewer.id, { ip: null, userAgent: null })
    expect(await validateSessionToken(db, token)).not.toBeNull()
    await updateUser(db, users.admin!, viewer.id, { status: 'deactivated' }, null)
    expect(await validateSessionToken(db, token)).toBeNull()
  })

  it('supports direct password creation, email editing, direct password reset, and permanent deletion', async () => {
    // Direct password creation
    const created = await createUser(
      db,
      users.superadmin!,
      { email: 'direct.user@example.com', name: 'Direct User', role: 'analyst', areaAccess: null, password: 'Initial-Pass-2026!' },
      null,
    )
    expect(created.setupPath).toBeNull()
    const [row1] = await db.query<{ hash: string | null }>(`SELECT password_hash AS hash FROM users WHERE id = $1`, [created.userId])
    expect(row1?.hash).toBeTruthy()
    expect(await verifyPassword('Initial-Pass-2026!', row1!.hash!)).toBe(true)

    // Email editing + duplicate email rejection
    await expectApiError(updateUser(db, users.superadmin!, created.userId, { email: 'admin@example.com' }, null), 409)
    const renamed = await updateUser(db, users.superadmin!, created.userId, { name: 'Direct Renamed', email: 'renamed.user@example.com' }, null)
    expect(renamed.email).toBe('renamed.user@example.com')

    // Lock account & create an active session, then directly reset password
    await db.query(`UPDATE users SET failed_login_count = 5, locked_until = now() + interval '15 minutes' WHERE id = $1`, [created.userId])
    const sessionToken = await createSession(db, created.userId, { ip: null, userAgent: null })
    expect(await validateSessionToken(db, sessionToken)).not.toBeNull()

    // Admin cannot reset another Admin's password, but can reset an Analyst's password
    await expectApiError(resetUserPassword(db, users.admin!, users.superadmin!.id, 'Strong-Pass-999!', null), 403)
    await expectApiError(resetUserPassword(db, users.admin!, created.userId, 'renamed.user12345', null), 400)

    const afterReset = await resetUserPassword(db, users.admin!, created.userId, 'Reset-Strong-2026!', null)
    expect(afterReset.lockedUntil).toBeNull()
    expect(await validateSessionToken(db, sessionToken)).toBeNull()
    const [row2] = await db.query<{ hash: string | null }>(`SELECT password_hash AS hash FROM users WHERE id = $1`, [created.userId])
    expect(await verifyPassword('Reset-Strong-2026!', row2!.hash!)).toBe(true)

    // Permanent deletion: blocks self-delete, role escalation, and deleting the last active super admin
    await expectApiError(deleteUser(db, users.superadmin!, users.superadmin!.id, null), 400)
    await expectApiError(deleteUser(db, users.admin!, users.superadmin!.id, null), 403)

    // Attach a forecast comment authored by this user to confirm FK ON DELETE SET NULL keeps comments intact
    const [fc] = await db.query<{ id: string }>(`SELECT id FROM forecasts LIMIT 1`)
    await db.query(`INSERT INTO forecast_comments (forecast_id, author_id, body) VALUES ($1, $2, 'Comment before delete')`, [fc!.id, created.userId])

    const del = await deleteUser(db, users.admin!, created.userId, null)
    expect(del).toEqual({ deleted: true, id: created.userId })
    expect(await getUser(db, created.userId)).toBeNull()

    const [comment] = await db.query<{ author_id: string | null }>(`SELECT author_id FROM forecast_comments WHERE body = 'Comment before delete'`)
    expect(comment?.author_id).toBeNull()

    const auditActions = (
      await db.query<{ action: string }>(`SELECT action FROM audit_log WHERE target_id = $1 ORDER BY id`, [created.userId])
    ).map((r) => r.action)
    expect(auditActions).toEqual(['user.created', 'user.updated', 'user.password_reset', 'user.deleted'])
  })
})

describe('PriceLabs sync (mock account)', () => {
  it('imports new data, rejects bad rows and is idempotent', async () => {
    const first = await runPriceLabsSync(db, { trigger: 'manual', actor: users.superadmin!, ip: null })
    expect(first.status).toBe('partial')
    expect(first.inserted).toBeGreaterThan(0)
    expect(first.rejected).toBe(4)
    const second = await runPriceLabsSync(db, { trigger: 'scheduled', actor: null, ip: null })
    expect(second.inserted).toBe(0)
    expect(second.updated).toBe(0)
    const [{ n }] = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM sync_runs`)) as [{ n: number }]
    expect(n).toBe(2)
  })
})
