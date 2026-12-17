import 'server-only'
import { toDay, toIsoDate } from '@/lib/dates'
import { recordAudit } from '@/server/audit'
import { ApiError } from '@/server/api'
import { serverConfig } from '@/server/config'
import { invalidatePerformanceData } from '@/server/data/repository'
import { DATASET_START } from '@/server/data/dummy/generator'
import type { Db, Queryable } from '@/server/db/client'
import { HttpPriceLabsClient } from './http-client'
import { mapListing, mapReservation, type MappedReservation } from './mapper'
import { MockPriceLabsClient } from './mock-client'
import type { PriceLabsClient } from './types'

/**
 * PriceLabs -> database synchronisation.
 * 1. Fetch listings; insert new villas, update changed ones (matched on the PriceLabs listing id).
 * 2. Fetch reservations page by page for the check-in window; validate and map each row.
 * 3. Insert new, update changed, count unchanged. Rejected rows are logged with the reason.
 * 4. Everything is written in one transaction, recorded in sync_runs and the audit log, and the
 *    dashboard cache is refreshed.
 * Without PRICELABS_API_KEY the mock client (dummy data in PriceLabs format) is used.
 */

const PROVIDER = 'pricelabs'
const BASE_CURRENCY = 'IDR'
const MAX_LOGGED_ERRORS = 50

export function getPriceLabsClient(): PriceLabsClient {
  return serverConfig.PRICELABS_API_KEY
    ? new HttpPriceLabsClient(serverConfig.PRICELABS_API_KEY, serverConfig.PRICELABS_API_BASE_URL)
    : new MockPriceLabsClient(serverConfig.DATA_AS_OF)
}

export interface SyncSummary {
  id: string
  status: 'succeeded' | 'partial' | 'failed'
  listingsFetched: number
  reservationsFetched: number
  inserted: number
  updated: number
  unchanged: number
  rejected: number
  skipped: number
  errors: { id: string; reason: string }[]
}

interface ExistingReservation {
  id: string
  externalId: string
  villaId: string
  source: string
  status: string
  bookedAt: string
  checkIn: string
  checkOut: string
  revenue: number
  cancelledAt: string | null
}

function changed(e: ExistingReservation, m: MappedReservation): boolean {
  return (
    e.villaId !== m.villaId || e.status !== m.status || e.bookedAt !== m.bookedAt || e.checkIn !== m.checkIn ||
    e.checkOut !== m.checkOut || Math.abs(e.revenue - m.revenue) > 0.005 || e.cancelledAt !== m.cancelledAt ||
    (m.source !== 'Unknown' && e.source !== m.source)
  )
}

const safeId = (prefix: string, externalId: string) => `${prefix}${externalId.replace(/[^A-Za-z0-9_-]/g, '_')}`.slice(0, 40)

export async function runPriceLabsSync(
  db: Db,
  options: { trigger: 'manual' | 'scheduled'; actor: { id: string; email: string } | null; ip: string | null },
): Promise<SyncSummary> {
  const client = getPriceLabsClient()

  // One sync at a time (a stuck run is ignored after 15 minutes).
  const running = await db.query(`SELECT 1 FROM sync_runs WHERE provider = $1 AND status = 'running' AND started_at > now() - interval '15 minutes'`, [PROVIDER])
  if (running.length) throw new ApiError(409, 'A sync is already running. Try again in a few minutes.')

  const [run] = await db.query<{ id: string }>(
    `INSERT INTO sync_runs (provider, mode, trigger, status, triggered_by) VALUES ($1, $2, $3, 'running', $4) RETURNING id`,
    [PROVIDER, client.mode, options.trigger, options.actor?.id ?? null],
  )
  const runId = run!.id
  const summary: SyncSummary = { id: runId, status: 'succeeded', listingsFetched: 0, reservationsFetched: 0, inserted: 0, updated: 0, unchanged: 0, rejected: 0, skipped: 0, errors: [] }
  const reject = (id: string, reason: string) => {
    summary.rejected += 1
    if (summary.errors.length < MAX_LOGGED_ERRORS) summary.errors.push({ id, reason })
  }

  try {
    // Fetch everything first, so a network failure never leaves a half-written import.
    const rawListings = await client.getListings()
    summary.listingsFetched = rawListings.length
    const pmsNames = new Set<string>()
    for (const l of rawListings) {
      const pms = (l as { pms?: unknown })?.pms
      if (typeof pms === 'string') pmsNames.add(pms)
    }
    const window = { startDate: DATASET_START, endDate: toIsoDate(toDay(serverConfig.DATA_AS_OF) + 366) }
    const rawReservations: unknown[] = []
    for (const pms of pmsNames) {
      for await (const page of client.getReservations({ pms, ...window })) rawReservations.push(...page)
    }
    summary.reservationsFetched = rawReservations.length

    await db.transaction(async (tx) => {
      const villaIdByListing = await syncListings(tx, rawListings, summary, reject)
      const existing = new Map(
        (
          await tx.query<ExistingReservation>(
            `SELECT id, external_id AS "externalId", villa_id AS "villaId", source, status, booked_at::text AS "bookedAt",
                    check_in::text AS "checkIn", check_out::text AS "checkOut", revenue::float8 AS revenue, cancelled_at::text AS "cancelledAt"
               FROM reservations WHERE external_source = $1`,
            [PROVIDER],
          )
        ).map((r) => [r.externalId, r]),
      )

      for (const raw of rawReservations) {
        const result = mapReservation(raw, villaIdByListing, BASE_CURRENCY)
        if (result.kind === 'skip') {
          summary.skipped += 1
          continue
        }
        if (result.kind === 'reject') {
          reject(result.id, result.reason)
          continue
        }
        const m = result.value
        const e = existing.get(m.externalId)
        if (!e) {
          await tx.query(
            `INSERT INTO reservations (id, villa_id, source, status, booked_at, check_in, check_out, nights, revenue, currency, guest_country, cancelled_at, external_source, external_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Unknown', $11, $12, $13)`,
            [safeId('PL-', m.externalId), m.villaId, m.source, m.status, m.bookedAt, m.checkIn, m.checkOut, m.nights, m.revenue, m.currency, m.cancelledAt, PROVIDER, m.externalId],
          )
          summary.inserted += 1
        } else if (changed(e, m)) {
          // Guest country is kept: PriceLabs never sends it.
          await tx.query(
            `UPDATE reservations SET villa_id = $2, source = CASE WHEN $3 = 'Unknown' THEN source ELSE $3 END, status = $4, booked_at = $5,
                    check_in = $6, check_out = $7, nights = $8, revenue = $9, cancelled_at = $10, updated_at = now()
              WHERE id = $1`,
            [e.id, m.villaId, m.source, m.status, m.bookedAt, m.checkIn, m.checkOut, m.nights, m.revenue, m.cancelledAt],
          )
          summary.updated += 1
        } else {
          summary.unchanged += 1
        }
      }

      summary.status = summary.rejected > 0 ? 'partial' : 'succeeded'
      await finishRun(tx, summary)
      await recordAudit(tx, {
        actorId: options.actor?.id ?? null, actorEmail: options.actor?.email ?? 'scheduler', action: 'integration.sync', targetType: 'integration', targetId: runId,
        details: { provider: PROVIDER, mode: client.mode, trigger: options.trigger, status: summary.status, inserted: summary.inserted, updated: summary.updated, rejected: summary.rejected },
        ip: options.ip,
      })
    })
    invalidatePerformanceData()
    return summary
  } catch (error) {
    summary.status = 'failed'
    summary.errors.unshift({ id: '-', reason: error instanceof Error ? error.message : 'Unknown error' })
    await finishRun(db, summary).catch(() => undefined)
    if (error instanceof ApiError) throw error
    console.error('[pricelabs] sync failed', error)
    throw new ApiError(502, `Sync failed: ${summary.errors[0]!.reason}`)
  }
}

async function syncListings(
  tx: Queryable,
  rawListings: unknown[],
  summary: SyncSummary,
  reject: (id: string, reason: string) => void,
): Promise<Map<string, string>> {
  const existing = await tx.query<{ id: string; externalId: string; name: string; bedrooms: number; city: string; area: string }>(
    `SELECT id, external_id AS "externalId", name, bedrooms, city, area FROM villas WHERE external_source = $1`,
    [PROVIDER],
  )
  const byExternal = new Map(existing.map((v) => [v.externalId, v]))
  const map = new Map(existing.map((v) => [v.externalId, v.id]))

  for (const raw of rawListings) {
    const result = mapListing(raw)
    if (result.kind === 'skip') continue
    if (result.kind === 'reject') {
      reject(`listing ${result.id}`, result.reason)
      continue
    }
    const l = result.value
    if (l.currency !== BASE_CURRENCY) {
      reject(`listing ${l.externalId}`, `Currency ${l.currency} not supported yet`)
      continue
    }
    const v = byExternal.get(l.externalId)
    if (!v) {
      const id = safeId('PL-', l.externalId)
      await tx.query(
        `INSERT INTO villas (id, name, bedrooms, city, area, active_from, currency, external_source, external_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, l.name, l.bedrooms, l.city, l.area, serverConfig.DATA_AS_OF, l.currency, PROVIDER, l.externalId],
      )
      map.set(l.externalId, id)
      summary.inserted += 1
    } else if (v.name !== l.name || v.bedrooms !== l.bedrooms || v.city !== l.city || v.area !== l.area) {
      await tx.query(`UPDATE villas SET name = $2, bedrooms = $3, city = $4, area = $5, updated_at = now() WHERE id = $1`, [v.id, l.name, l.bedrooms, l.city, l.area])
      summary.updated += 1
    }
  }
  return map
}

async function finishRun(db: Queryable, s: SyncSummary) {
  await db.query(
    `UPDATE sync_runs SET status = $2, finished_at = now(), listings_fetched = $3, reservations_fetched = $4,
            inserted = $5, updated = $6, unchanged = $7, rejected = $8, errors = $9 WHERE id = $1`,
    [s.id, s.status, s.listingsFetched, s.reservationsFetched, s.inserted, s.updated, s.unchanged, s.rejected, JSON.stringify(s.errors)],
  )
}

export interface SyncRunRow {
  id: string
  mode: string
  trigger: string
  status: string
  startedAt: string
  finishedAt: string | null
  triggeredBy: string | null
  listingsFetched: number
  reservationsFetched: number
  inserted: number
  updated: number
  unchanged: number
  rejected: number
  errors: { id: string; reason: string }[]
}

export async function listSyncRuns(db: Queryable, limit = 20): Promise<SyncRunRow[]> {
  const rows = await db.query<Omit<SyncRunRow, 'startedAt' | 'finishedAt'> & { startedAt: Date; finishedAt: Date | null }>(
    `SELECT r.id, r.mode, r.trigger, r.status, r.started_at AS "startedAt", r.finished_at AS "finishedAt", u.name AS "triggeredBy",
            r.listings_fetched AS "listingsFetched", r.reservations_fetched AS "reservationsFetched", r.inserted, r.updated,
            r.unchanged, r.rejected, r.errors
       FROM sync_runs r LEFT JOIN users u ON u.id = r.triggered_by
      WHERE r.provider = $1 ORDER BY r.started_at DESC LIMIT $2`,
    [PROVIDER, limit],
  )
  return rows.map((r) => ({ ...r, startedAt: new Date(r.startedAt).toISOString(), finishedAt: r.finishedAt ? new Date(r.finishedAt).toISOString() : null }))
}
