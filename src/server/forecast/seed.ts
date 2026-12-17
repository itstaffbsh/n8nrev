import 'server-only'
import type { Role } from '@/lib/auth/permissions'
import { addMonths, toDay, toIsoDate } from '@/lib/dates'
import type { ForecastValues } from '@/lib/forecast/types'
import { serverConfig } from '@/server/config'
import { readPerformanceData } from '@/server/data/repository'
import type { Db } from '@/server/db/client'
import { nextForecastMonth } from './engine'
import { addComment, applyWorkflowAction, changeValues, generateForecast } from './service'

/**
 * Demo forecast history: the four months up to the as-of month, each generated with only the
 * bookings known at that time (same lead time as today's upcoming month), then taken through
 * the workflow by the demo users, so every status, revision type and comment kind is visible.
 */
export async function seedForecasts(db: Db): Promise<void> {
  const [{ n } = { n: 0 }] = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM forecasts`)
  if (n > 0) return

  const users = await db.query<{ id: string; email: string; role: Role }>(`SELECT id, email, role FROM users WHERE status = 'active'`)
  const byEmail = (email: string) => users.find((u) => u.email === email)
  const analyst = byEmail('analyst@example.com')
  const analyst2 = byEmail('analyst2@example.com')
  const admin = byEmail('admin@example.com')
  const superAdmin = byEmail('superadmin@example.com')
  if (!analyst || !analyst2 || !admin || !superAdmin) return // demo users not seeded

  const asOf = serverConfig.DATA_AS_OF
  const perf = { asOf, ...(await readPerformanceData(db)) }
  const upcoming = toDay(nextForecastMonth(asOf))
  const leadDays = upcoming - toDay(asOf)
  const month = (offset: number) => toIsoDate(addMonths(upcoming, offset))
  // Timestamp helper: `day` days after the forecast's as-of date, at `hour` UTC.
  const at = (asOfDay: number, day: number, hour: number) => `${toIsoDate(asOfDay + day)}T${String(hour).padStart(2, '0')}:00:00Z`

  const current = async (id: string) => {
    const [row] = await db.query<{ revisionId: string; values: ForecastValues }>(
      `SELECT f.current_revision_id AS "revisionId", r.metric_values AS values
         FROM forecasts f JOIN forecast_revisions r ON r.id = f.current_revision_id WHERE f.id = $1`,
      [id],
    )
    return row!
  }
  const adjust = async (id: string, actor: typeof analyst, mode: 'adjust' | 'override', f: { rn?: number; adr?: number }, reason: string, when: string) => {
    const cur = await current(id)
    await changeValues(
      db,
      actor,
      id,
      {
        roomNights: Math.round(cur.values.roomNights * (f.rn ?? 1)),
        adr: Math.round(cur.values.adr * (f.adr ?? 1)),
        reservations: Math.round(cur.values.reservations * (f.rn ?? 1)),
        reason,
        expectedRevisionId: cur.revisionId,
      },
      mode,
      null,
      when,
    )
  }
  const workflow = async (id: string, actor: typeof analyst, action: 'submit' | 'approve' | 'return', when: string, note?: string) => {
    const cur = await current(id)
    const input = action === 'return' ? { action, expectedRevisionId: cur.revisionId, note: note! } : { action, expectedRevisionId: cur.revisionId }
    await applyWorkflowAction(db, actor, id, input, null, when)
  }
  const generate = async (offset: number, actor: typeof analyst) => {
    const target = month(offset)
    const asOfDay = toDay(target) - leadDays
    const { id } = await generateForecast(db, actor, target, null, { asOf: toIsoDate(asOfDay), at: at(asOfDay, 0, 2), perf })
    return { id, d: asOfDay }
  }

  // 4 months ago: adjusted by an analyst, then approved by the admin.
  {
    const { id, d } = await generate(-4, analyst)
    await addComment(db, analyst2, id, 'Pickup looks conservative for the school holidays. Agents are asking about the larger villas.', null, at(d, 0, 6))
    await adjust(id, analyst, 'adjust', { rn: 1.04 }, 'Two group bookings for 6BR+ villas confirmed by our agent partner, not yet in the system.', at(d, 1, 3))
    await workflow(id, analyst, 'submit', at(d, 1, 4))
    await workflow(id, admin, 'approve', at(d, 2, 2))
  }
  // 3 months ago: approved exactly as the system generated it.
  {
    const { id, d } = await generate(-3, analyst2)
    await workflow(id, analyst2, 'submit', at(d, 0, 5))
    await addComment(db, admin, id, 'Pace is in line with last year. Approving the system forecast as is.', null, at(d, 1, 2))
    await workflow(id, admin, 'approve', at(d, 1, 2))
  }
  // 2 months ago: returned once, re-submitted, approved, then overridden after approval.
  {
    const { id, d } = await generate(-2, analyst)
    await adjust(id, analyst, 'adjust', { adr: 0.95 }, 'Competitors in Seminyak and Canggu cut low-season rates by ~10%; we are matching on longer stays.', at(d, 1, 3))
    await workflow(id, analyst, 'submit', at(d, 1, 4))
    await workflow(id, admin, 'return', at(d, 2, 2), 'Please also reflect the two villas going into maintenance mid-month.')
    await adjust(id, analyst, 'adjust', { rn: 0.97 }, 'Removed nights for the two villas in scheduled maintenance (pool resurfacing).', at(d, 2, 5))
    await workflow(id, analyst, 'submit', at(d, 2, 6))
    await workflow(id, admin, 'approve', at(d, 3, 2))
    await adjust(id, superAdmin, 'override', { rn: 0.98 }, 'Owner blocked 12 nights in a 5BR villa for personal use after approval; reducing room nights.', at(d, 6, 3))
    await addComment(db, superAdmin, id, 'Override needs re-approval next week once the owner confirms the exact dates.', null, at(d, 6, 4))
  }
  // Last month: adjusted and submitted, waiting for approval.
  {
    const { id, d } = await generate(-1, analyst2)
    await adjust(id, analyst2, 'adjust', { adr: 1.04 }, 'Festive-season minimum stays and rates were raised after this forecast was generated.', at(d, 1, 3))
    await addComment(db, analyst, id, 'Agree with the ADR uplift. Room nights look right given current pace.', null, at(d, 1, 6))
    await workflow(id, analyst2, 'submit', at(d, 2, 2))
  }
  console.info('[db] seeded 4 demo forecasts with revisions, workflow events and comments')
}
