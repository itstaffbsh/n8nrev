import 'server-only'
import path from 'node:path'
import { z } from 'zod'

/**
 * Server configuration, read from environment variables and validated once at startup.
 * Secrets live only here (server side) and are never sent to the browser.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  /** PostgreSQL server. When empty, an embedded PostgreSQL (PGlite) stored in PGLITE_DATA_DIR is used. */
  DATABASE_URL: optional,
  PGLITE_DATA_DIR: z.string().default('.data/pglite'),
  /**
   * "Today" for the dummy dataset. Fixed so the numbers don't drift day to day.
   * Nights after this date are treated as future (on-the-books), not actuals.
   */
  DATA_AS_OF: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default('2026-12-10'),
  /** Seed demo users on first start. Defaults to on outside production. */
  SEED_DEMO_USERS: optional,
  /** Password given to the seeded demo users. Required when demo users are seeded. */
  SEED_DEMO_PASSWORD: optional,
  /** Email of the first Super Admin when demo users are not seeded (gets a one-time setup link). */
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().default('admin@example.com'),
  /** Minutes of inactivity before a session expires, and absolute session lifetime in hours. */
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(120),
  SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(12),
  /** PriceLabs. Without an API key the integration runs against built-in mock data. */
  PRICELABS_API_KEY: optional,
  PRICELABS_API_BASE_URL: z.string().url().default('https://api.pricelabs.co'),
  /** Shared secret for the scheduled-sync endpoint (sent as "Authorization: Bearer <secret>"). */
  CRON_SECRET: optional,
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`)
}

const env = parsed.data

export const serverConfig = {
  ...env,
  isProduction: env.NODE_ENV === 'production',
  // Runtime data, not source: excluded from build output tracing.
  pgliteDataDir: path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.PGLITE_DATA_DIR),
  seedDemoUsers: env.SEED_DEMO_USERS ? env.SEED_DEMO_USERS === 'true' : env.NODE_ENV !== 'production',
}
