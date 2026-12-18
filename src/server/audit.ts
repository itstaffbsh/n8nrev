import 'server-only'
import type { Queryable } from '@/server/db/client'

/**
 * Audit trail for sensitive operations. Call inside the same transaction as the change, so a
 * change is never saved without its audit entry. Never put passwords or tokens in `details`.
 */
export type AuditAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.account_locked'
  | 'auth.logout'
  | 'auth.password_set'
  | 'auth.password_changed'
  | 'user.created'
  | 'user.updated'
  | 'user.role_changed'
  | 'user.access_changed'
  | 'user.deactivated'
  | 'user.reactivated'
  | 'user.deleted'
  | 'user.password_reset'
  | 'user.password_reset_link'
  | 'forecast.generated'
  | 'forecast.adjusted'
  | 'forecast.submitted'
  | 'forecast.approved'
  | 'forecast.returned'
  | 'forecast.overridden'
  | 'forecast.commented'
  | 'integration.sync'

export interface AuditEntry {
  actorId?: string | null
  actorEmail?: string | null
  action: AuditAction
  targetType?: 'user' | 'forecast' | 'integration' | 'session'
  targetId?: string | null
  details?: Record<string, unknown>
  ip?: string | null
  /** Override the timestamp (used only when seeding historical demo data). */
  occurredAt?: string
}

export async function recordAudit(db: Queryable, entry: AuditEntry): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (actor_id, actor_email, action, target_type, target_id, details, ip, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()))`,
    [
      entry.actorId ?? null,
      entry.actorEmail ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId ?? null,
      JSON.stringify(entry.details ?? {}),
      entry.ip ?? null,
      entry.occurredAt ?? null,
    ],
  )
}
