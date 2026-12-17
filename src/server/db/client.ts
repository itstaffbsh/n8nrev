import 'server-only'
import { mkdir } from 'node:fs/promises'
import { serverConfig } from '@/server/config'
import { runMigrations } from './migrate'
import { seedDatabase } from './seed'

/**
 * Minimal database interface shared by both drivers:
 * - PGlite: embedded PostgreSQL (WASM), used when DATABASE_URL is not set. No install needed.
 * - pg:     a regular PostgreSQL server, used when DATABASE_URL is set.
 *
 * Always pass user input as $1, $2 ... parameters, never by string concatenation.
 */
export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>
}

export interface Db extends Queryable {
  /** Run several statements (no parameters). Used for migrations only. */
  exec(sql: string): Promise<void>
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}

async function createPgliteDb(dataDir: string | undefined): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (dataDir) await mkdir(dataDir, { recursive: true })
  const pg = dataDir ? await PGlite.create(dataDir) : await PGlite.create()
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await pg.query<T>(sql, params)).rows
    },
    async exec(sql: string) {
      await pg.exec(sql)
    },
    transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      return pg.transaction((tx) =>
        fn({
          async query<R>(sql: string, params: unknown[] = []) {
            return (await tx.query<R>(sql, params)).rows
          },
        }),
      )
    },
    close: () => pg.close(),
  }
}

async function createPgServerDb(connectionString: string): Promise<Db> {
  const { Pool } = await import('pg')
  const pool = new Pool({ connectionString, max: 10 })
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await pool.query(sql, params)).rows as T[]
    },
    async exec(sql: string) {
      await pool.query(sql)
    },
    async transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await fn({
          async query<R>(sql: string, params: unknown[] = []) {
            return (await client.query(sql, params)).rows as R[]
          },
        })
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

/** Open a database, apply migrations and seed it. `memory` is used by tests. */
export async function openDatabase(options: { memory?: boolean } = {}): Promise<Db> {
  const db = options.memory
    ? await createPgliteDb(undefined)
    : serverConfig.DATABASE_URL
      ? await createPgServerDb(serverConfig.DATABASE_URL)
      : await createPgliteDb(serverConfig.pgliteDataDir)
  await runMigrations(db)
  await seedDatabase(db)
  return db
}

// One connection per server process. Stored on globalThis so hot reload in development
// does not open the same PGlite data directory twice.
const store = globalThis as unknown as { __villaDb?: Promise<Db> }

export function getDb(): Promise<Db> {
  if (!store.__villaDb) {
    store.__villaDb = openDatabase().catch((error: unknown) => {
      store.__villaDb = undefined
      throw error
    })
  }
  return store.__villaDb
}
