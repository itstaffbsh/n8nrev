# Deployment

The app is one Node.js server (`next start`) plus a PostgreSQL database.

## Options

| Setup | When |
|-------|------|
| **One server, embedded database (PGlite)** | Small team, one instance. Keep `.data/` on a persistent disk and back it up |
| **One or more servers + PostgreSQL** (`DATABASE_URL`) | Recommended for production: managed backups, psql access. Several instances also need a shared rate-limit store (see SECURITY.md) |

## Steps (any Linux server or VM)

```bash
npm ci
npm run build
NODE_ENV=production \
DATABASE_URL=postgresql://villa_app:…@db-host:5432/villa_dashboard \
BOOTSTRAP_ADMIN_EMAIL=you@yourcompany.com \
PRICELABS_API_KEY=… \
CRON_SECRET=… \
npm start                       # port 3000; PORT=8080 to change
```

On first start the app applies the migrations. With no demo users (the production default),
it creates the Super Admin `BOOTSTRAP_ADMIN_EMAIL` and prints a **one-time setup link** (valid
72 h) to the server log. Open it, set a password, then create the other users under **Users**.

Put a reverse proxy (nginx, Caddy, a cloud load balancer) in front for HTTPS. It must
**overwrite** `X-Forwarded-For` and `X-Forwarded-Host`. See the checklist in [SECURITY.md](SECURITY.md#deployment-checklist).

## Docker

```bash
docker build -t villa-dashboard .
docker run -d -p 3000:3000 \
  -v villa-data:/app/.data \
  -e BOOTSTRAP_ADMIN_EMAIL=you@yourcompany.com \
  -e PRICELABS_API_KEY=… -e CRON_SECRET=… \
  villa-dashboard
docker logs <container>        # shows the one-time setup link on first start
```

The image runs as the non-root `node` user. The embedded database lives in the `/app/.data`
volume; pass `-e DATABASE_URL=…` to use PostgreSQL instead.

> **The Dockerfile has not been built yet.** Docker was not running on the development machine.
> Build and start it once before relying on it. In particular, confirm that `next start` loads
> `next.config.ts` after dev dependencies are pruned.

## PostgreSQL user rights

Create a dedicated database user that owns the app's tables. To make the audit trail
append-only even for someone with the app's credentials, run this after the first start:

```sql
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM villa_app;
```

## Scheduled PriceLabs sync

Call the endpoint hourly (or as often as needed) from cron, a cloud scheduler or CI:

```bash
curl -fsS -X POST https://your-host/api/integrations/pricelabs/scheduled -H "Authorization: Bearer $CRON_SECRET"
```

Each run is listed on the **Data sync** page and in the audit log.

## Backups

- **PostgreSQL:** daily `pg_dump`, or the provider's automated backups.
- **PGlite:** stop the server (or snapshot the disk) and copy `.data/pglite`. Copying the folder
  while the server is writing can produce an inconsistent copy.

Reservation data can be re-synced from PriceLabs. Users, forecasts, comments and the audit log
exist only in this database, so they must be backed up.

## Upgrades

1. Back up the database.
2. Deploy the new version and run `npm ci && npm run build`.
3. Restart. New migrations run automatically on start.

Migrations only move forward. To roll back, restore the backup.

## Health check

`GET /login` returns 200 when the server and database are up.
