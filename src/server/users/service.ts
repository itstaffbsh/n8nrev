import 'server-only'
import { canManageUser, ROLE_LABELS, type Role } from '@/lib/auth/permissions'
import type { CreateUserInput, UpdateUserInput, UserSummary } from '@/lib/users/schemas'
import { recordAudit } from '@/server/audit'
import { ApiError } from '@/server/api'
import { hashPassword } from '@/server/auth/password'
import type { SessionUser } from '@/server/auth/session'
import { deleteUserSessions } from '@/server/auth/session'
import { createPasswordToken } from '@/server/auth/tokens'
import type { Db, Queryable } from '@/server/db/client'

/**
 * User management rules (enforced here, on the server):
 * - Admins manage Analysts and Viewers; only Super Admins manage Admins and Super Admins.
 * - Nobody can change their own role, deactivate themselves, or delete themselves.
 * - There must always be at least one active Super Admin.
 * - New users get a one-time invite link unless a password is set directly from /data-admin.
 * - Super Admins always see all areas.
 */

const USER_COLUMNS = `id, email, name, role, status, area_access AS "areaAccess", password_hash IS NOT NULL AS "hasPassword",
  last_login_at AS "lastLoginAt", created_at AS "createdAt",
  CASE WHEN locked_until > now() THEN locked_until END AS "lockedUntil"`

type Row = Omit<UserSummary, 'lastLoginAt' | 'createdAt' | 'lockedUntil'> & { lastLoginAt: Date | null; createdAt: Date; lockedUntil: Date | null }

const toSummary = (r: Row): UserSummary => ({
  ...r,
  lastLoginAt: r.lastLoginAt ? new Date(r.lastLoginAt).toISOString() : null,
  createdAt: new Date(r.createdAt).toISOString(),
  lockedUntil: r.lockedUntil ? new Date(r.lockedUntil).toISOString() : null,
})

export async function listUsers(db: Queryable): Promise<UserSummary[]> {
  const rows = await db.query<Row>(`SELECT ${USER_COLUMNS} FROM users ORDER BY status, CASE role WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 WHEN 'analyst' THEN 2 ELSE 3 END, name`)
  return rows.map(toSummary)
}

export async function getUser(db: Queryable, id: string): Promise<UserSummary | null> {
  const [row] = await db.query<Row>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id])
  return row ? toSummary(row) : null
}

async function knownAreas(db: Queryable): Promise<Set<string>> {
  return new Set((await db.query<{ area: string }>(`SELECT DISTINCT area FROM villas`)).map((r) => r.area))
}

async function normalizeAreas(db: Queryable, role: Role, areas: string[] | null): Promise<string[] | null> {
  if (role === 'super_admin' || areas === null) return null
  if (areas.length === 0) throw new ApiError(400, 'Please check the highlighted fields', [{ field: 'areaAccess', message: 'Select at least one area, or All areas' }])
  const valid = await knownAreas(db)
  const unknown = areas.filter((a) => !valid.has(a))
  if (unknown.length) throw new ApiError(400, `Unknown area: ${unknown.join(', ')}`)
  return [...new Set(areas)].sort()
}

function assertCanManage(actor: SessionUser, targetRole: Role) {
  if (!canManageUser(actor.role, targetRole)) {
    throw new ApiError(403, `${ROLE_LABELS[actor.role]}s cannot manage ${ROLE_LABELS[targetRole]} accounts`)
  }
}

function assertPasswordNotEmail(password: string, email: string) {
  const local = email.split('@')[0]?.toLowerCase() ?? ''
  if (local && password.toLowerCase().includes(local)) {
    throw new ApiError(400, 'Please check the highlighted fields', [
      { field: 'password', message: 'Do not use the email name in the password' },
    ])
  }
}

export async function createUser(db: Db, actor: SessionUser, input: CreateUserInput, ip: string | null) {
  assertCanManage(actor, input.role)
  let passwordHash: string | null = null
  if (input.password) {
    assertPasswordNotEmail(input.password, input.email)
    passwordHash = await hashPassword(input.password)
  }

  return db.transaction(async (tx) => {
    const [exists] = await tx.query(`SELECT 1 FROM users WHERE email = $1`, [input.email])
    if (exists) throw new ApiError(409, 'Please check the highlighted fields', [{ field: 'email', message: 'A user with this email already exists' }])
    const areas = await normalizeAreas(tx, input.role, input.areaAccess)
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO users (email, name, role, area_access, password_hash, password_changed_at, created_by)
       VALUES ($1, $2, $3, $4, $5::text, CASE WHEN $5::text IS NOT NULL THEN now() END, $6)
       RETURNING id`,
      [input.email, input.name, input.role, areas, passwordHash, actor.id],
    )
    const userId = row!.id
    const setupPath = passwordHash ? null : `/reset-password?token=${await createPasswordToken(tx, userId, 'invite', actor.id)}`
    await recordAudit(tx, {
      actorId: actor.id, actorEmail: actor.email, action: 'user.created', targetType: 'user', targetId: userId,
      details: { email: input.email, role: input.role, areaAccess: areas, ...(passwordHash ? { passwordSetDirectly: true } : {}) }, ip,
    })
    return { userId, setupPath }
  })
}

export async function updateUser(db: Db, actor: SessionUser, userId: string, input: UpdateUserInput, ip: string | null): Promise<UserSummary> {
  return db.transaction(async (tx) => {
    const target = await getUser(tx, userId)
    if (!target) throw new ApiError(404, 'User not found')
    assertCanManage(actor, target.role)
    const isSelf = target.id === actor.id
    if (isSelf && input.role && input.role !== target.role) throw new ApiError(400, 'You cannot change your own role')
    if (isSelf && input.status === 'deactivated') throw new ApiError(400, 'You cannot deactivate your own account')
    if (input.role) assertCanManage(actor, input.role)

    const nextEmail = input.email ?? target.email
    if (nextEmail !== target.email) {
      const [exists] = await tx.query(`SELECT 1 FROM users WHERE email = $1 AND id <> $2`, [nextEmail, userId])
      if (exists) throw new ApiError(409, 'Please check the highlighted fields', [{ field: 'email', message: 'A user with this email already exists' }])
    }

    const nextRole = input.role ?? target.role
    const nextStatus = input.status ?? target.status
    const nextAreas = input.areaAccess !== undefined ? await normalizeAreas(tx, nextRole, input.areaAccess) : nextRole === 'super_admin' ? null : target.areaAccess

    // Never leave the system without an active Super Admin.
    if (target.role === 'super_admin' && target.status === 'active' && (nextRole !== 'super_admin' || nextStatus !== 'active')) {
      const [{ n } = { n: 0 }] = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'super_admin' AND status = 'active'`)
      if (n <= 1) throw new ApiError(400, 'This is the last active Super Admin. Add another Super Admin first.')
    }

    await tx.query(
      `UPDATE users SET email = $2, name = $3, role = $4, area_access = $5, status = $6, updated_at = now() WHERE id = $1`,
      [userId, nextEmail, input.name ?? target.name, nextRole, nextAreas, nextStatus],
    )

    const base = { actorId: actor.id, actorEmail: actor.email, targetType: 'user' as const, targetId: userId, ip }
    const profileChanges: Record<string, { from: string; to: string }> = {}
    if (input.name && input.name !== target.name) profileChanges.name = { from: target.name, to: input.name }
    if (nextEmail !== target.email) profileChanges.email = { from: target.email, to: nextEmail }
    if (Object.keys(profileChanges).length > 0) await recordAudit(tx, { ...base, action: 'user.updated', details: profileChanges })
    if (nextRole !== target.role) await recordAudit(tx, { ...base, action: 'user.role_changed', details: { from: target.role, to: nextRole } })
    if (JSON.stringify(nextAreas) !== JSON.stringify(target.areaAccess)) {
      await recordAudit(tx, { ...base, action: 'user.access_changed', details: { from: target.areaAccess ?? 'all', to: nextAreas ?? 'all' } })
    }
    if (nextStatus !== target.status) {
      await recordAudit(tx, { ...base, action: nextStatus === 'deactivated' ? 'user.deactivated' : 'user.reactivated' })
    }
    // Role, access, email or status changes take effect immediately: end the user's sessions.
    if (
      nextStatus === 'deactivated' ||
      nextRole !== target.role ||
      nextEmail !== target.email ||
      JSON.stringify(nextAreas) !== JSON.stringify(target.areaAccess)
    ) {
      await deleteUserSessions(tx, userId, isSelf ? actor.sessionId : undefined)
    }
    return (await getUser(tx, userId))!
  })
}

export async function createResetLink(db: Db, actor: SessionUser, userId: string, ip: string | null) {
  return db.transaction(async (tx) => {
    const target = await getUser(tx, userId)
    if (!target) throw new ApiError(404, 'User not found')
    assertCanManage(actor, target.role)
    if (target.status !== 'active') throw new ApiError(400, 'Reactivate the user first')
    const purpose = target.hasPassword ? 'reset' : 'invite'
    const token = await createPasswordToken(tx, userId, purpose, actor.id)
    await recordAudit(tx, { actorId: actor.id, actorEmail: actor.email, action: 'user.password_reset_link', targetType: 'user', targetId: userId, details: { purpose }, ip })
    return { setupPath: `/reset-password?token=${token}`, purpose, expiresInHours: purpose === 'reset' ? 1 : 72 }
  })
}

export async function resetUserPassword(db: Db, actor: SessionUser, userId: string, password: string, ip: string | null): Promise<UserSummary> {
  const existing = await getUser(db, userId)
  if (!existing) throw new ApiError(404, 'User not found')
  assertCanManage(actor, existing.role)
  assertPasswordNotEmail(password, existing.email)

  const hash = await hashPassword(password)
  return db.transaction(async (tx) => {
    const target = await getUser(tx, userId)
    if (!target) throw new ApiError(404, 'User not found')
    assertCanManage(actor, target.role)
    assertPasswordNotEmail(password, target.email)

    await tx.query(
      `UPDATE users
          SET password_hash = $2, password_changed_at = now(), failed_login_count = 0, locked_until = NULL, updated_at = now()
        WHERE id = $1`,
      [userId, hash],
    )
    await tx.query(`UPDATE password_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId])
    await deleteUserSessions(tx, userId, target.id === actor.id ? actor.sessionId : undefined)
    await recordAudit(tx, {
      actorId: actor.id, actorEmail: actor.email, action: 'user.password_reset', targetType: 'user', targetId: userId,
      details: { email: target.email }, ip,
    })
    return (await getUser(tx, userId))!
  })
}

export async function deleteUser(db: Db, actor: SessionUser, userId: string, ip: string | null): Promise<{ deleted: true; id: string }> {
  return db.transaction(async (tx) => {
    const target = await getUser(tx, userId)
    if (!target) throw new ApiError(404, 'User not found')
    assertCanManage(actor, target.role)
    if (target.id === actor.id) throw new ApiError(400, 'You cannot delete your own account')

    if (target.role === 'super_admin' && target.status === 'active') {
      const [{ n } = { n: 0 }] = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'super_admin' AND status = 'active'`)
      if (n <= 1) throw new ApiError(400, 'This is the last active Super Admin. Add another Super Admin first.')
    }

    await tx.query(`DELETE FROM users WHERE id = $1`, [userId])
    await recordAudit(tx, {
      actorId: actor.id, actorEmail: actor.email, action: 'user.deleted', targetType: 'user', targetId: userId,
      details: { email: target.email, name: target.name, role: target.role }, ip,
    })
    return { deleted: true, id: userId }
  })
}
