import 'server-only'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Db } from './client'

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations')

/**
 * Applies db/migrations/NNN_name.sql files in order, each in its own transaction, and records
 * them in schema_migrations. Already-applied files are skipped. Never edit an applied file:
 * add a new one instead.
 */
export async function runMigrations(db: Db): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)

  const applied = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name))
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f)).sort()
  const newlyApplied: string[] = []

  for (const file of files) {
    if (applied.has(file)) continue
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8')
    try {
      // File names are validated by the regex above, so inlining them is safe.
      await db.exec(`BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES ('${file}');\nCOMMIT;`)
    } catch (error) {
      await db.exec('ROLLBACK').catch(() => undefined)
      throw new Error(`Migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    newlyApplied.push(file)
  }
  return newlyApplied
}
