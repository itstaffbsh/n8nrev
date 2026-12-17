import 'server-only'
import type { BlockedNight, Reservation, Villa } from '@/lib/domain/types'
import { serverConfig } from '@/server/config'
import { getDb, type Queryable } from '@/server/db/client'

/**
 * Data access contract for performance data. Business logic only talks to this interface,
 * so the storage behind it (embedded PGlite, PostgreSQL server, PriceLabs-synced rows) can
 * change without touching calculations or UI.
 */
export interface PerformanceRepository {
  /** Date of the latest known data ("today" for the dataset). */
  getAsOfDate(): Promise<string>
  /** The main dataset (dummy / PriceLabs). Never includes Guesty rows. */
  getVillas(): Promise<Villa[]>
  getReservations(): Promise<Reservation[]>
  /** Blocked (not bookable) nights of the main dataset's villas. */
  getBlockedNights(): Promise<BlockedNight[]>
  /** Guesty rows written by the n8n workflow, kept apart from the main dataset. */
  getGuestyData(): Promise<GuestySnapshot>
}

export interface Snapshot {
  villas: Villa[]
  reservations: Reservation[]
  /** Nights the villas' calendars were blocked; not bookable. Empty when none are known. */
  blockedNights?: BlockedNight[]
}

/** Stay dates (inclusive) one successful Guesty sync loaded completely. */
export interface SyncCoverage {
  from: string
  to: string
  finishedAt: string
  /** Reservations the sync could not store (they are missing from the data). */
  rejected: number
}

export interface GuestySnapshot extends Snapshot {
  blockedNights: BlockedNight[]
  coverage: SyncCoverage[]
}

/**
 * Rows the n8n Guesty workflow writes carry external_source 'guesty'. They are a separate
 * dataset: the dashboard uses them only for periods a Guesty sync covered (see
 * dashboard-service), and forecasts never see them.
 */
export const GUESTY_SOURCE = 'guesty'

const VILLA_COLUMNS = `id, name, bedrooms, city, area, active_from::text AS "activeFrom", active_to::text AS "activeTo", currency`
const RESERVATION_COLUMNS = `id, villa_id AS "villaId", source, status, booked_at::text AS "bookedAt", check_in::text AS "checkIn",
            check_out::text AS "checkOut", nights, revenue::float8 AS revenue, currency, guest_country AS "guestCountry",
            cancelled_at::text AS "cancelledAt"`

/** Read the main dataset's villas and reservations (everything except Guesty rows), mapped to the domain types. */
export async function readPerformanceData(db: Queryable): Promise<Snapshot> {
  const villas = await db.query<Villa>(
    `SELECT ${VILLA_COLUMNS} FROM villas WHERE external_source IS DISTINCT FROM $1 ORDER BY id`,
    [GUESTY_SOURCE],
  )
  const reservations = await db.query<Reservation>(
    `SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE external_source IS DISTINCT FROM $1 ORDER BY check_in, id`,
    [GUESTY_SOURCE],
  )
  const blockedNights = await readBlockedNights(db, false)
  return { villas, reservations, blockedNights }
}

async function readBlockedNights(db: Queryable, guesty: boolean): Promise<BlockedNight[]> {
  return db.query<BlockedNight>(
    `SELECT b.villa_id AS "villaId", b.night::text AS night
       FROM villa_blocked_nights b JOIN villas v ON v.id = b.villa_id
      WHERE ${guesty ? 'v.external_source = $1' : 'v.external_source IS DISTINCT FROM $1'}
      ORDER BY b.villa_id, b.night`,
    [GUESTY_SOURCE],
  )
}

/** Read the Guesty dataset and the stay dates each successful Guesty sync covered. */
export async function readGuestyData(db: Queryable): Promise<GuestySnapshot> {
  const villas = await db.query<Villa>(`SELECT ${VILLA_COLUMNS} FROM villas WHERE external_source = $1 ORDER BY id`, [GUESTY_SOURCE])
  const reservations = await db.query<Reservation>(
    `SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE external_source = $1 ORDER BY check_in, id`,
    [GUESTY_SOURCE],
  )
  const coverage = await db.query<SyncCoverage>(
    `SELECT coverage_from::text AS "from", coverage_to::text AS "to", to_char(finished_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "finishedAt", rejected
       FROM sync_runs
      WHERE provider = $1 AND status IN ('succeeded', 'partial') AND coverage_from IS NOT NULL AND finished_at IS NOT NULL
      ORDER BY finished_at DESC`,
    [GUESTY_SOURCE],
  )
  const blockedNights = await readBlockedNights(db, true)
  return { villas, reservations, blockedNights, coverage }
}

/**
 * Reads villas and reservations from PostgreSQL. The dataset is small enough (tens of thousands
 * of rows) to keep a snapshot in memory; it is reloaded after every data sync via
 * invalidatePerformanceData(). It also expires after SNAPSHOT_TTL_MS, because tools outside the
 * app (n8n) can write to villas and reservations directly.
 * See docs/ARCHITECTURE.md for when to move to SQL aggregation.
 */
const SNAPSHOT_TTL_MS = 60_000

class DbPerformanceRepository implements PerformanceRepository {
  private snapshot: Promise<{ main: Snapshot; guesty: GuestySnapshot }> | null = null
  private loadedAt = 0

  invalidate() {
    this.snapshot = null
  }

  private load(): Promise<{ main: Snapshot; guesty: GuestySnapshot }> {
    if (this.snapshot && Date.now() - this.loadedAt > SNAPSHOT_TTL_MS) this.snapshot = null
    if (!this.snapshot) this.loadedAt = Date.now()
    this.snapshot ??= getDb()
      .then(async (db) => ({ main: await readPerformanceData(db), guesty: await readGuestyData(db) }))
      .catch((error: unknown) => {
        this.snapshot = null
        throw error
      })
    return this.snapshot
  }

  async getAsOfDate() {
    return serverConfig.DATA_AS_OF
  }

  async getVillas() {
    return (await this.load()).main.villas
  }

  async getReservations() {
    return (await this.load()).main.reservations
  }

  async getBlockedNights() {
    return (await this.load()).main.blockedNights ?? []
  }

  async getGuestyData() {
    return (await this.load()).guesty
  }
}

// Kept on globalThis so dev hot reloads reuse one instance. The key carries a version: bump it
// when the class changes shape, or a running dev server keeps serving the old instance.
const store = globalThis as unknown as { __performanceRepoV3?: DbPerformanceRepository }

export function getPerformanceRepository(): PerformanceRepository {
  store.__performanceRepoV3 ??= new DbPerformanceRepository()
  return store.__performanceRepoV3
}

/** Call after villas or reservations change (e.g. a PriceLabs sync). */
export function invalidatePerformanceData(): void {
  store.__performanceRepoV3?.invalidate()
}
