import 'server-only'
import { serverConfig } from '@/server/config'
import { hashPassword } from '@/server/auth/password'
import { generateDummyDataset } from '@/server/data/dummy/generator'
import type { Db, Queryable } from './client'

/**
 * Seeds an empty database with the dummy dataset. Each part is skipped when its table already
 * has rows, so this is safe to run on every start.
 */
export async function seedDatabase(db: Db): Promise<void> {
  await seedPerformanceData(db)
  await seedUsers(db)
  // Forecast seeding needs the forecast engine; it is loaded lazily to keep startup order simple.
  const { seedForecasts } = await import('@/server/forecast/seed')
  await seedForecasts(db)
}

async function count(db: Queryable, table: 'villas' | 'users'): Promise<number> {
  const [row] = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)
  return row?.n ?? 0
}

/** Multi-row INSERT in chunks: one round trip per chunk instead of per row. */
async function insertRows(tx: Queryable, table: string, columns: string[], rows: unknown[][], chunkSize = 500) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize)
    const params: unknown[] = []
    const tuples = chunk.map((row) => `(${row.map((value) => `$${params.push(value)}`).join(', ')})`)
    await tx.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')}`, params)
  }
}

async function seedPerformanceData(db: Db) {
  if ((await count(db, 'villas')) > 0) return
  const data = generateDummyDataset(serverConfig.DATA_AS_OF)

  await db.transaction(async (tx) => {
    await insertRows(
      tx,
      'villas',
      ['id', 'name', 'bedrooms', 'city', 'area', 'active_from', 'active_to', 'currency', 'external_source', 'external_id'],
      // Each dummy villa is linked to the matching listing in the mock PriceLabs account.
      data.villas.map((v) => [v.id, v.name, v.bedrooms, v.city, v.area, v.activeFrom, v.activeTo, v.currency, 'pricelabs', `PL-${v.id}`]),
    )
    await insertRows(
      tx,
      'reservations',
      ['id', 'villa_id', 'source', 'status', 'booked_at', 'check_in', 'check_out', 'nights', 'revenue', 'currency', 'guest_country', 'cancelled_at', 'external_source', 'external_id'],
      // Reservation ids double as the mock PriceLabs reservation_id, so a sync updates them instead of duplicating.
      data.reservations.map((r) => [
        r.id, r.villaId, r.source, r.status, r.bookedAt, r.checkIn, r.checkOut, r.nights, r.revenue, r.currency, r.guestCountry, r.cancelledAt, 'pricelabs', r.id,
      ]),
    )
  })
  console.info(`[db] seeded ${data.villas.length} villas and ${data.reservations.length} reservations`)
}

export const DEMO_USERS = [
  { email: 'superadmin@example.com', name: 'Ayu Pratiwi', role: 'super_admin', areas: null, status: 'active' },
  { email: 'admin@example.com', name: 'Made Santika', role: 'admin', areas: null, status: 'active' },
  { email: 'analyst@example.com', name: 'Dwika Dyananda', role: 'analyst', areas: null, status: 'active' },
  { email: 'analyst2@example.com', name: 'Putu Artha', role: 'analyst', areas: null, status: 'active' },
  { email: 'viewer@example.com', name: 'Nyoman Sari', role: 'viewer', areas: null, status: 'active' },
  { email: 'viewer.ubud@example.com', name: 'Ketut Ariani', role: 'viewer', areas: ['Ubud', 'Tegallalang'], status: 'active' },
  { email: 'former.analyst@example.com', name: 'Wayan Lestari', role: 'analyst', areas: null, status: 'deactivated' },
] as const

async function seedUsers(db: Db) {
  if ((await count(db, 'users')) > 0) return

  if (serverConfig.seedDemoUsers && serverConfig.SEED_DEMO_PASSWORD) {
    const hash = await hashPassword(serverConfig.SEED_DEMO_PASSWORD)
    await db.transaction(async (tx) => {
      for (const u of DEMO_USERS) {
        await tx.query(
          `INSERT INTO users (email, name, role, status, password_hash, area_access, password_changed_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())`,
          [u.email, u.name, u.role, u.status, hash, u.areas],
        )
      }
    })
    console.info(`[db] seeded ${DEMO_USERS.length} demo users (password from SEED_DEMO_PASSWORD)`)
    return
  }

  // No demo users: create the first Super Admin with a one-time setup link printed to the server log.
  const { createPasswordToken } = await import('@/server/auth/tokens')
  const email = serverConfig.BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  const [user] = await db.query<{ id: string }>(
    `INSERT INTO users (email, name, role) VALUES ($1, 'Administrator', 'super_admin') RETURNING id`,
    [email],
  )
  const token = await createPasswordToken(db, user!.id, 'invite', null)
  console.warn(`[db] created Super Admin ${email}. Set the password within 72 hours at: /reset-password?token=${token}`)
}
