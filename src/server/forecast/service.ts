import 'server-only'
import { can } from '@/lib/auth/permissions'
import { MONTH_LONG, dayParts, toDay } from '@/lib/dates'
import type { EditValuesInput, WorkflowActionInput } from '@/lib/forecast/schemas'
import {
  deriveValues,
  STATUS_LABELS,
  type ForecastActions,
  type ForecastDetail,
  type ForecastInputs,
  type ForecastOutlook,
  type ForecastRevision,
  type ForecastStatus,
  type ForecastSummary,
  type ForecastValues,
  type OfficialForecast,
  type RevisionKind,
  type TimelineItem,
} from '@/lib/forecast/types'
import { recordAudit, type AuditAction } from '@/server/audit'
import { ApiError } from '@/server/api'
import type { SessionUser } from '@/server/auth/session'
import { getPerformanceRepository, type Snapshot } from '@/server/data/repository'
import type { Db, Queryable } from '@/server/db/client'
import { backtest, computeActual, computeSystemForecast, nextForecastMonth } from './engine'
import { computeOutlook } from './outlook'

/**
 * Forecast workflow (enforced here):
 *
 *   generate ─▶ DRAFT ──submit──▶ UNDER REVIEW ──approve──▶ APPROVED ──override──▶ OVERRIDDEN
 *                 ▲  adjust          │ return (with note)                          │ submit
 *                 └──────────────────┘                                  UNDER REVIEW ◀─┘
 *
 * - The system forecast is revision 1 and is never changed. Every adjustment or override is a new
 *   revision with a required reason, the author and a timestamp.
 * - Analysts and above adjust drafts, submit and comment. Admins and above approve, return and
 *   override approved forecasts. You cannot approve a forecast you submitted yourself
 *   (Super Admins excepted), so every approval involves a second person.
 * - "Latest approved" always points at the revision that was approved, even after an override.
 * - Forecasts cover the whole portfolio, so users limited to certain areas cannot access them.
 */

export function assertPortfolioAccess(user: SessionUser): void {
  if (user.areaAccess !== null) throw new ApiError(403, 'Forecasts cover all villas. Your account is limited to some areas.')
}

export function monthLabel(targetMonth: string): string {
  const { year, month } = dayParts(toDay(targetMonth))
  return `${MONTH_LONG[month - 1]} ${year}`
}

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null)

interface ForecastRow {
  id: string
  targetMonth: string
  status: ForecastStatus
  asOfDate: string
  methodVersion: string
  systemValues: ForecastValues
  otbValues: ForecastInputs['otb']
  inputs: ForecastInputs
  currentRevisionId: string
  approvedRevisionId: string | null
  submittedById: string | null
  submittedBy: string | null
  createdBy: string | null
  createdAt: Date
  updatedAt: Date
}

const FORECAST_SELECT = `
  SELECT f.id, f.target_month::text AS "targetMonth", f.status, f.as_of_date::text AS "asOfDate", f.method_version AS "methodVersion",
         f.system_values AS "systemValues", f.otb_values AS "otbValues", f.inputs,
         f.current_revision_id AS "currentRevisionId", f.approved_revision_id AS "approvedRevisionId",
         f.submitted_by AS "submittedById", s.name AS "submittedBy", c.name AS "createdBy", f.created_at AS "createdAt", f.updated_at AS "updatedAt"
    FROM forecasts f
    LEFT JOIN users s ON s.id = f.submitted_by
    LEFT JOIN users c ON c.id = f.created_by`

async function loadPerformance() {
  const repo = getPerformanceRepository()
  const [asOf, villas, reservations] = await Promise.all([repo.getAsOfDate(), repo.getVillas(), repo.getReservations()])
  return { asOf, villas, reservations }
}

export async function listForecasts(db: Queryable): Promise<ForecastSummary[]> {
  const rows = await db.query<{
    id: string; targetMonth: string; status: ForecastStatus; systemValues: ForecastValues; currentValues: ForecastValues
    approvedValues: ForecastValues | null; revisionCount: number; commentCount: number; updatedAt: Date
  }>(
    `SELECT f.id, f.target_month::text AS "targetMonth", f.status, f.system_values AS "systemValues",
            cur.metric_values AS "currentValues", app.metric_values AS "approvedValues", f.updated_at AS "updatedAt",
            (SELECT count(*)::int FROM forecast_revisions r WHERE r.forecast_id = f.id) AS "revisionCount",
            (SELECT count(*)::int FROM forecast_comments c WHERE c.forecast_id = f.id) AS "commentCount"
       FROM forecasts f
       JOIN forecast_revisions cur ON cur.id = f.current_revision_id
       LEFT JOIN forecast_revisions app ON app.id = f.approved_revision_id
      WHERE f.scope = 'portfolio'
      ORDER BY f.target_month DESC`,
  )
  const { asOf, villas, reservations } = await loadPerformance()
  return rows.map((r) => {
    const actual = computeActual(villas, reservations, r.targetMonth, asOf)
    return {
      id: r.id,
      targetMonth: r.targetMonth,
      monthLabel: monthLabel(r.targetMonth),
      status: r.status,
      systemRevenue: r.systemValues.revenue,
      currentRevenue: r.currentValues.revenue,
      approvedRevenue: r.approvedValues?.revenue ?? null,
      actualRevenue: actual?.revenue ?? null,
      actualComplete: actual?.complete ?? false,
      revisionCount: r.revisionCount,
      commentCount: r.commentCount,
      updatedAt: iso(r.updatedAt)!,
    }
  })
}

export async function getForecastOverview() {
  const { asOf, villas, reservations } = await loadPerformance()
  const next = nextForecastMonth(asOf)
  const leadDays = toDay(next) - toDay(asOf)
  return { asOf, nextMonth: next, nextMonthLabel: monthLabel(next), leadDays, backtest: backtest(villas, reservations, asOf, leadDays, 6) }
}

/** Rolling 12-month outlook from the as-of month onward (portfolio). */
export async function getForecastOutlook(): Promise<ForecastOutlook> {
  const { asOf, villas, reservations } = await loadPerformance()
  return computeOutlook(villas, reservations, asOf)
}

/** Every month's official number: the latest approved version, or the current one until approved. */
export async function listOfficialForecasts(db: Queryable): Promise<OfficialForecast[]> {
  const rows = await db.query<{
    id: string; targetMonth: string; status: ForecastStatus
    currentValues: ForecastValues; currentNo: number; approvedValues: ForecastValues | null; approvedNo: number | null
  }>(
    `SELECT f.id, f.target_month::text AS "targetMonth", f.status,
            cur.metric_values AS "currentValues", cur.revision_no AS "currentNo",
            app.metric_values AS "approvedValues", app.revision_no AS "approvedNo"
       FROM forecasts f
       JOIN forecast_revisions cur ON cur.id = f.current_revision_id
       LEFT JOIN forecast_revisions app ON app.id = f.approved_revision_id
      WHERE f.scope = 'portfolio'`,
  )
  return rows.map((r) => ({
    id: r.id,
    targetMonth: r.targetMonth,
    status: r.status,
    values: r.approvedValues ?? r.currentValues,
    versionLabel: r.approvedValues ? `Approved · rev ${r.approvedNo}` : `${STATUS_LABELS[r.status]} · rev ${r.currentNo}`,
  }))
}

async function getRevisions(db: Queryable, forecastId: string): Promise<ForecastRevision[]> {
  const rows = await db.query<Omit<ForecastRevision, 'createdAt'> & { createdAt: Date }>(
    `SELECT r.id, r.revision_no AS "revisionNo", r.kind, r.metric_values AS values, r.reason, u.name AS "createdBy", r.created_at AS "createdAt"
       FROM forecast_revisions r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.forecast_id = $1 ORDER BY r.revision_no`,
    [forecastId],
  )
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)! }))
}

async function getTimeline(db: Queryable, forecastId: string): Promise<TimelineItem[]> {
  const events = await db.query<{ id: string; kind: string; fromStatus: string | null; toStatus: string | null; note: string | null; revisionNo: number | null; actor: string | null; at: Date }>(
    `SELECT e.id, e.kind, e.from_status AS "fromStatus", e.to_status AS "toStatus", e.note, r.revision_no AS "revisionNo", u.name AS actor, e.created_at AS at
       FROM forecast_events e LEFT JOIN users u ON u.id = e.actor_id LEFT JOIN forecast_revisions r ON r.id = e.revision_id
      WHERE e.forecast_id = $1`,
    [forecastId],
  )
  const comments = await db.query<{ id: string; body: string; actor: string; at: Date }>(
    `SELECT c.id, c.body, COALESCE(u.name, 'Deleted user') AS actor, c.created_at AS at
       FROM forecast_comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.forecast_id = $1`,
    [forecastId],
  )
  return [
    ...events.map((e) => ({ type: 'event' as const, ...e, at: iso(e.at)! })),
    ...comments.map((c) => ({ type: 'comment' as const, ...c, at: iso(c.at)! })),
  ].sort((a, b) => a.at.localeCompare(b.at))
}

function actionsFor(user: SessionUser, f: ForecastRow): ForecastActions {
  const edit = can(user.role, 'forecast:edit')
  const approveRole = can(user.role, 'forecast:approve')
  const ownSubmission = f.submittedById === user.id && user.role !== 'super_admin'
  return {
    adjust: edit && f.status === 'draft',
    submit: edit && (f.status === 'draft' || f.status === 'overridden'),
    approve: approveRole && f.status === 'under_review' && !ownSubmission,
    approveBlockedReason: approveRole && f.status === 'under_review' && ownSubmission ? 'You submitted this forecast, so another approver must approve it.' : null,
    returnToDraft: approveRole && f.status === 'under_review',
    override: approveRole && f.status === 'approved',
    comment: edit,
  }
}

export async function getForecastDetail(db: Queryable, user: SessionUser, id: string): Promise<ForecastDetail | null> {
  const [f] = await db.query<ForecastRow>(`${FORECAST_SELECT} WHERE f.id = $1`, [id])
  if (!f) return null
  const [revisions, timeline, { asOf, villas, reservations }] = await Promise.all([getRevisions(db, id), getTimeline(db, id), loadPerformance()])
  const current = revisions.find((r) => r.id === f.currentRevisionId)!
  return {
    id: f.id,
    targetMonth: f.targetMonth,
    monthLabel: monthLabel(f.targetMonth),
    status: f.status,
    asOfDate: f.asOfDate,
    methodVersion: f.methodVersion,
    createdBy: f.createdBy,
    createdAt: iso(f.createdAt)!,
    submittedBy: f.submittedBy,
    system: f.systemValues,
    otb: f.otbValues,
    inputs: f.inputs,
    current,
    approved: revisions.find((r) => r.id === f.approvedRevisionId) ?? null,
    actual: computeActual(villas, reservations, f.targetMonth, asOf),
    revisions,
    timeline,
    actions: actionsFor(user, f),
  }
}

// ---------------------------------------------------------------- changes

interface Actor {
  id: string
  email: string
  role: SessionUser['role']
}

/** Optional fixed timestamp, used only when seeding historical demo data. */
type At = string | undefined

async function addRevision(tx: Queryable, forecastId: string, kind: RevisionKind, values: ForecastValues, reason: string | null, actor: Actor, at: At) {
  const [{ next } = { next: 1 }] = await tx.query<{ next: number }>(
    `SELECT COALESCE(max(revision_no), 0)::int + 1 AS next FROM forecast_revisions WHERE forecast_id = $1`,
    [forecastId],
  )
  const [row] = await tx.query<{ id: string }>(
    `INSERT INTO forecast_revisions (forecast_id, revision_no, kind, metric_values, reason, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, now())) RETURNING id`,
    [forecastId, next, kind, JSON.stringify(values), reason, actor.id, at ?? null],
  )
  return { id: row!.id, revisionNo: next }
}

async function addEvent(
  tx: Queryable,
  e: { forecastId: string; kind: string; from?: ForecastStatus | null; to?: ForecastStatus | null; revisionId?: string | null; note?: string | null; actor: Actor; at: At },
) {
  await tx.query(
    `INSERT INTO forecast_events (forecast_id, kind, from_status, to_status, revision_id, note, actor_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()))`,
    [e.forecastId, e.kind, e.from ?? null, e.to ?? null, e.revisionId ?? null, e.note ?? null, e.actor.id, e.at ?? null],
  )
}

async function audit(tx: Queryable, actor: Actor, action: AuditAction, forecastId: string, details: Record<string, unknown>, ip: string | null, at: At) {
  await recordAudit(tx, { actorId: actor.id, actorEmail: actor.email, action, targetType: 'forecast', targetId: forecastId, details, ip, occurredAt: at })
}

/** Locks the forecast row for the rest of the transaction and checks nobody changed it meanwhile. */
async function lockForecast(tx: Queryable, id: string, expectedRevisionId?: string) {
  const [f] = await tx.query<{ id: string; status: ForecastStatus; targetMonth: string; currentRevisionId: string; submittedBy: string | null; bookable: number }>(
    `SELECT id, status, target_month::text AS "targetMonth", current_revision_id AS "currentRevisionId", submitted_by AS "submittedBy",
            (system_values->>'bookableNights')::int AS bookable
       FROM forecasts WHERE id = $1 FOR UPDATE`,
    [id],
  )
  if (!f) throw new ApiError(404, 'Forecast not found')
  if (expectedRevisionId && f.currentRevisionId !== expectedRevisionId) {
    throw new ApiError(409, 'Someone else changed this forecast while you were working. Reload to see the latest version.')
  }
  return f
}

function valuesDiff(before: ForecastValues, after: ForecastValues) {
  const keys = ['roomNights', 'adr', 'reservations', 'revenue', 'occupancy'] as const
  return Object.fromEntries(keys.filter((k) => before[k] !== after[k]).map((k) => [k, { from: before[k], to: after[k] }]))
}

export async function generateForecast(
  db: Db,
  actor: Actor,
  targetMonth: string,
  ip: string | null,
  /** Seeding only: generate as of an earlier date, with already-loaded data. */
  options: { asOf?: string; at?: At; perf?: Snapshot & { asOf: string } } = {},
) {
  const perf = options.perf ?? (await loadPerformance())
  const asOf = options.asOf ?? perf.asOf
  if (!options.asOf && targetMonth !== nextForecastMonth(perf.asOf)) {
    throw new ApiError(400, `Forecasts can be generated for the upcoming month only (${monthLabel(nextForecastMonth(perf.asOf))}).`)
  }
  const result = computeSystemForecast(perf.villas, perf.reservations, targetMonth, asOf)
  return db.transaction(async (tx) => {
    const [exists] = await tx.query<{ id: string }>(`SELECT id FROM forecasts WHERE target_month = $1 AND scope = 'portfolio'`, [targetMonth])
    if (exists) throw new ApiError(409, `A forecast for ${monthLabel(targetMonth)} already exists.`)
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO forecasts (target_month, status, as_of_date, method_version, system_values, otb_values, inputs, created_by, created_at, updated_at)
       VALUES ($1, 'draft', $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()), COALESCE($8::timestamptz, now())) RETURNING id`,
      [targetMonth, asOf, result.inputs.methodVersion, JSON.stringify(result.values), JSON.stringify(result.otb), JSON.stringify(result.inputs), actor.id, options.at ?? null],
    )
    const id = row!.id
    const rev = await addRevision(tx, id, 'system', result.values, null, actor, options.at)
    await tx.query(`UPDATE forecasts SET current_revision_id = $2 WHERE id = $1`, [id, rev.id])
    await addEvent(tx, { forecastId: id, kind: 'generated', to: 'draft', revisionId: rev.id, actor, at: options.at })
    await audit(tx, actor, 'forecast.generated', id, { month: targetMonth.slice(0, 7), revenue: result.values.revenue, roomNights: result.values.roomNights }, ip, options.at)
    return { id }
  })
}

/** Adjust a draft, or override an approved forecast. Both always need a reason. */
export async function changeValues(db: Db, actor: Actor, id: string, input: EditValuesInput, mode: 'adjust' | 'override', ip: string | null, at?: At) {
  return db.transaction(async (tx) => {
    const f = await lockForecast(tx, id, input.expectedRevisionId)
    if (mode === 'adjust' && f.status !== 'draft') throw new ApiError(409, 'Only draft forecasts can be adjusted. Approved forecasts can be overridden by an approver.')
    if (mode === 'override') {
      if (!can(actor.role, 'forecast:approve')) throw new ApiError(403, 'Only approvers can override an approved forecast')
      if (f.status !== 'approved') throw new ApiError(409, 'Only approved forecasts can be overridden')
    }
    if (input.roomNights > f.bookable) throw new ApiError(400, 'Please check the highlighted fields', [{ field: 'roomNights', message: `Cannot exceed ${f.bookable} bookable nights` }])

    const [before] = await tx.query<{ values: ForecastValues }>(`SELECT metric_values AS values FROM forecast_revisions WHERE id = $1`, [f.currentRevisionId])
    const values = deriveValues(input, f.bookable)
    const diff = valuesDiff(before!.values, values)
    if (Object.keys(diff).length === 0) throw new ApiError(400, 'The new values are the same as the current ones')

    const kind = mode === 'adjust' ? 'adjustment' : 'override'
    const rev = await addRevision(tx, id, kind, values, input.reason, actor, at)
    const nextStatus: ForecastStatus = mode === 'override' ? 'overridden' : 'draft'
    await tx.query(`UPDATE forecasts SET current_revision_id = $2, status = $3, updated_at = COALESCE($4::timestamptz, now()) WHERE id = $1`, [id, rev.id, nextStatus, at ?? null])
    await addEvent(tx, { forecastId: id, kind: mode === 'adjust' ? 'adjusted' : 'overridden', from: f.status, to: nextStatus, revisionId: rev.id, note: input.reason, actor, at })
    await audit(tx, actor, mode === 'adjust' ? 'forecast.adjusted' : 'forecast.overridden', id, { revision: rev.revisionNo, changes: diff, reason: input.reason }, ip, at)
    return { revisionId: rev.id }
  })
}

export async function applyWorkflowAction(db: Db, actor: Actor, id: string, input: WorkflowActionInput, ip: string | null, at?: At) {
  return db.transaction(async (tx) => {
    const f = await lockForecast(tx, id, input.expectedRevisionId)
    let next: ForecastStatus
    switch (input.action) {
      case 'submit':
        if (!can(actor.role, 'forecast:edit')) throw new ApiError(403, 'You cannot submit forecasts')
        if (f.status !== 'draft' && f.status !== 'overridden') throw new ApiError(409, 'Only draft or overridden forecasts can be submitted')
        next = 'under_review'
        await tx.query(`UPDATE forecasts SET status = $2, submitted_by = $3, updated_at = COALESCE($4::timestamptz, now()) WHERE id = $1`, [id, next, actor.id, at ?? null])
        break
      case 'approve':
        if (!can(actor.role, 'forecast:approve')) throw new ApiError(403, 'You cannot approve forecasts')
        if (f.status !== 'under_review') throw new ApiError(409, 'Only forecasts under review can be approved')
        if (f.submittedBy === actor.id && actor.role !== 'super_admin') throw new ApiError(403, 'You submitted this forecast, so another approver must approve it.')
        next = 'approved'
        await tx.query(`UPDATE forecasts SET status = $2, approved_revision_id = current_revision_id, updated_at = COALESCE($3::timestamptz, now()) WHERE id = $1`, [id, next, at ?? null])
        break
      case 'return':
        if (!can(actor.role, 'forecast:approve')) throw new ApiError(403, 'You cannot return forecasts')
        if (f.status !== 'under_review') throw new ApiError(409, 'Only forecasts under review can be returned')
        next = 'draft'
        await tx.query(`UPDATE forecasts SET status = $2, updated_at = COALESCE($3::timestamptz, now()) WHERE id = $1`, [id, next, at ?? null])
        break
    }
    const note = input.action === 'return' ? input.note : null
    const kind = input.action === 'submit' ? 'submitted' : input.action === 'approve' ? 'approved' : 'returned'
    await addEvent(tx, { forecastId: id, kind, from: f.status, to: next, revisionId: f.currentRevisionId, note, actor, at })
    await audit(tx, actor, `forecast.${kind}` as AuditAction, id, { from: f.status, to: next, ...(note ? { note } : {}) }, ip, at)
    return { status: next }
  })
}

export async function addComment(db: Db, actor: Actor, id: string, body: string, ip: string | null, at?: At) {
  return db.transaction(async (tx) => {
    await lockForecast(tx, id)
    await tx.query(
      `INSERT INTO forecast_comments (forecast_id, author_id, body, created_at) VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()))`,
      [id, actor.id, body, at ?? null],
    )
    await audit(tx, actor, 'forecast.commented', id, { length: body.length }, ip, at)
  })
}
