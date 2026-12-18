import 'server-only'
import { z } from 'zod'
import type { Queryable } from '@/server/db/client'

export const AUDIT_GROUPS = {
  auth: 'Sign-in & passwords',
  user: 'Users & permissions',
  forecast: 'Forecasts',
  integration: 'Data sync',
} as const

export const auditQuerySchema = z.object({
  group: z.enum(Object.keys(AUDIT_GROUPS) as [keyof typeof AUDIT_GROUPS]).optional(),
  actor: z.string().uuid().optional(),
  target: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  /** Keyset pagination: entries with id lower than this. */
  before: z.coerce.number().int().positive().optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

export interface AuditEntryView {
  id: number
  occurredAt: string
  actorId: string | null
  actorName: string | null
  actorEmail: string | null
  action: string
  targetType: string | null
  targetId: string | null
  targetLabel: string | null
  details: Record<string, unknown>
  ip: string | null
}

export async function listAudit(db: Queryable, q: AuditQuery): Promise<AuditEntryView[]> {
  const rows = await db.query<Omit<AuditEntryView, 'occurredAt'> & { occurredAt: Date }>(
    `SELECT a.id::int AS id, a.occurred_at AS "occurredAt", a.actor_id AS "actorId", u.name AS "actorName", a.actor_email AS "actorEmail",
            a.action, a.target_type AS "targetType", a.target_id AS "targetId",
            CASE a.target_type
              WHEN 'user' THEN COALESCE((SELECT t.name FROM users t WHERE t.id::text = a.target_id), a.details->>'name', a.details->>'email')
              WHEN 'forecast' THEN (SELECT to_char(f.target_month, 'FMMonth YYYY') FROM forecasts f WHERE f.id::text = a.target_id)
            END AS "targetLabel",
            a.details, a.ip
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
      WHERE ($1::text IS NULL OR a.action LIKE $1 || '.%')
        AND ($2::uuid IS NULL OR a.actor_id = $2)
        AND ($3::text IS NULL OR a.target_id = $3)
        AND ($4::bigint IS NULL OR a.id < $4)
      ORDER BY a.id DESC
      LIMIT $5`,
    [q.group ?? null, q.actor ?? null, q.target ?? null, q.before ?? null, q.limit],
  )
  return rows.map((r) => ({ ...r, occurredAt: new Date(r.occurredAt).toISOString() }))
}
