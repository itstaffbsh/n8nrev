# Database

PostgreSQL. By default the app runs an **embedded PostgreSQL (PGlite)** stored in
`.data/pglite`, so it needs no installation. Set `DATABASE_URL` to use a regular PostgreSQL
server (14 or later) instead. The same SQL runs on both.

- Connection: `src/server/db/client.ts` (one connection or pool per process)
- Migrations: `db/migrations/NNN_name.sql`, applied in order on start, each in a transaction,
  recorded in `schema_migrations`. Never edit an applied migration; add a new file.
- Seed: `src/server/db/seed.ts`. It only fills empty tables, so it is safe on every start.

## Local Docker setup (this machine)

This machine runs the database in Docker, next to n8n, from
`C:\Users\Dwika DyanandaKumara\n8n-local\docker-compose.yml`.

- The PostgreSQL 19 container is `villa_postgres`, with database `villa_dashboard`. Its data is
  kept in the volume `villa_pg_data`.
- The dashboard connects to `localhost:5433` through `DATABASE_URL` in `.env.local`. It owns the
  tables with role `villa`.
- Port 5433 is used because the Windows PostgreSQL 19 service already has 5432.
- Passwords are in `n8n-local\.env`. Never commit that file or paste it anywhere.
- n8n connects as `n8n_reader` through the credential **Villa Dashboard Postgres (read-only)**,
  using host `villa_postgres` and port 5432.

What `n8n_reader` can and can't do:
- Every transaction is read-only.
- It can read every table except `sessions` and `password_tokens`.
- On `users`, it can read every column except `password_hash`, `failed_login_count`,
  `locked_until` and `password_changed_at`.
- New tables created by `villa` become readable automatically.
- If a new table holds secrets, revoke the grant: `REVOKE SELECT ON <table> FROM n8n_reader`.

n8n can also write, through the credential **Villa Dashboard Postgres (read-write)** (login
`n8n_writer`):
- It reads the same tables and columns as `n8n_reader`.
- It can insert, update and delete in `villas`, `reservations` and `sync_runs`.
- It owns the schema `n8n_work`, where it can create its own staging tables.
- It can't write to `users`, `sessions`, `password_tokens`, `audit_log` or the forecast tables,
  and it can't drop tables. Forecast changes and overrides must go through the app, so that each
  one is recorded with a reason and the original forecast is kept.
- Rows written by n8n must pass the table checks. For example, `reservations.guest_country` is
  required, and `nights` must equal `check_out - check_in`.
- The dashboard reloads villas and reservations at most once a minute, so n8n's changes appear
  within about 60 seconds.

### Guesty data (n8n workflow, test)

The n8n workflow **Guesty → Dashboard: reservations sync (test)** loads real Guesty reservations
for the stay dates set in its **Settings** node. Synced so far: 8 Dec 2026 and 1–30 Nov 2026
(about 9 minutes for a month). A copy is in `n8n/guesty-reservations-sync.json`; the copy in n8n is
the one that runs.

- Long stays (more nights than the 60-day lookback) are searched in one-month check-out windows:
  one open-ended search sometimes makes Guesty's database time out.

- Rows are saved with `external_source = 'guesty'`: listings in `villas`, bookings in
  `reservations`. Each run adds a `sync_runs` row with provider `guesty` and the stay dates it fully
  loaded (`coverage_from`, `coverage_to`, migration 005).
- Guesty rows are a separate dataset. The dashboard and Performance Details use them only when the
  selected period lies inside one sync's covered dates, and then show a "Live data from Guesty"
  banner. Every other period, and forecasts and the user pages, use the main (dummy) data.
- With Guesty data, the comparison period is hidden unless a sync covered it too.
- Revenue = `money.fareAccommodationAdjusted`: the accommodation fare after discounts and markups,
  without taxes, cleaning or other fees. Owner stays are not sales: their nights are saved as
  blocked nights. Only confirmed (incl. checked in or out) and cancelled bookings are kept;
  inquiries, declined and expired ones are not bookings.
- Supply for occupancy = every active Guesty listing, plus deactivated listings that have a stay in
  the window. Combined listings (e.g. "10BR A & B") count as their own villa next to their parts.
- Occupancy follows Guesty's rule (Advanced Analytics): booked nights ÷ bookable nights, and nights
  with a calendar block are not bookable. The workflow reads every listing's calendar for the window
  (`GET /v1/availability-pricing/api/calendar/listings`) and saves blocked nights in
  `villa_blocked_nights`: manual, owner, iCal, smart-rule and other non-booking blocks, plus nights
  of owner stays. Nights booked by guests and "reserved" holds stay bookable. A blocked night that a
  confirmed guest stay also occupies is counted as sold, not removed.
- Guesty retires `GET /v1/reservations` on 1 March 2027. The workflow uses it for long stays and
  for reservation details, so those steps must move to the v3 API before then.
- Guesty allows 5 access tokens a day. n8n caches the token in the "Guesty API" credential and
  reuses it for 24 hours.

In pgAdmin, the server is registered as **Villa Dashboard (Docker)**: `localhost`, port 5433,
database `villa_dashboard`, user `villa`. The password is `VILLA_PG_PASSWORD` in `n8n-local\.env`.

To manage the containers:
- Start or stop them with `docker compose up -d` or `docker compose stop`, run in `n8n-local`.
- Open a SQL shell with `docker exec -it villa_postgres psql -U villa -d villa_dashboard`.
- To use the embedded PGlite database again, remove `DATABASE_URL` from `.env.local`.

## Tables

### Performance data (`001_performance_data.sql`)

**villas**

| Column | Type | Notes |
|--------|------|-------|
| id | text PK | |
| name, city, area | text | |
| bedrooms | int | ≥ 1 |
| active_from, active_to | date | Sellable period; `active_to` NULL = still active |
| currency | text | `IDR` |
| external_source, external_id | text | e.g. `pricelabs` + listing id; unique together |

**reservations**

| Column | Type | Notes |
|--------|------|-------|
| id | text PK | |
| villa_id | text FK → villas | |
| source | text | Channel, e.g. Airbnb |
| status | text | `confirmed` or `cancelled` |
| booked_at, check_in, check_out | date | |
| nights | int | |
| revenue | numeric(16,2) | Accommodation revenue, excluding taxes and fees; ≥ 0 |
| currency, guest_country | text | |
| cancelled_at | date | Set if and only if cancelled |
| external_source, external_id | text | Unique together; makes syncs update instead of duplicate |

Checks enforced by the database:

- `check_out > check_in`
- `nights = check_out − check_in`
- `booked_at ≤ check_in`
- `(status = 'cancelled') = (cancelled_at IS NOT NULL)`

Indexes cover the check-in, stay-date and villa lookups.

**villa_blocked_nights** (`006_villa_blocked_nights.sql`): nights a villa could not be booked.

| Column | Type | Notes |
|--------|------|-------|
| villa_id | text FK → villas | Deleted with the villa; PK with `night` |
| night | date | |
| reason | text | Guesty block keys joined with `+`, e.g. `m` manual, `o` owner, `ic` iCal, `sr` smart rule, `u` unavailable without a reason |

Bookable nights = nights a villa is live − its blocked nights that no confirmed stay occupies.
Each Guesty run replaces the blocked nights of Guesty villas inside its window.

### Users and security (`002_users_auth_audit.sql`)

| Table | Purpose |
|-------|---------|
| **users** | email (lowercase, unique), name, role, status (`active`/`deactivated`), `password_hash` (NULL until the invite is used), `area_access` (text[], NULL = all areas), `failed_login_count`, `locked_until`, `last_login_at`, `password_changed_at`, `created_by` |
| **sessions** | `id` = SHA-256 of the session token (the token itself is never stored), `user_id`, `expires_at`, `last_seen_at`, ip, user agent |
| **password_tokens** | One-time invite and reset links: hashed token, purpose, `expires_at`, `used_at` |
| **audit_log** | bigserial id, `occurred_at`, `actor_id`, `actor_email` (text, so failed sign-ins for unknown emails are kept), `action`, `target_type`, `target_id`, `details` (jsonb), ip |

### Forecasts (`003_forecasts.sql`)

| Table | Purpose |
|-------|---------|
| **forecasts** | One row per month and scope (unique). `target_month` must be the 1st. `status` in draft / under_review / approved / overridden. `system_values`, `otb_values` and `inputs` (jsonb) are frozen at generation. `current_revision_id`, `approved_revision_id`, `submitted_by`, `created_by` |
| **forecast_revisions** | Every version of the numbers: `revision_no`, `kind` (system / adjustment / override), `metric_values` (jsonb), `reason`, author, time. **The database requires a reason of 10+ characters for every non-system revision** |
| **forecast_events** | Workflow timeline: kind, from/to status, revision, note, actor, time |
| **forecast_comments** | Discussion, 1–2000 characters |

Rows are never deleted or overwritten by the app. Concurrent changes lock the forecast row
(`SELECT … FOR UPDATE`) and compare the expected revision.

### Integrations (`004_integrations.sql`)

**sync_runs** records each PriceLabs sync and each Guesty sync from n8n:

- provider, mode (`mock`/`live`), trigger (`manual`/`scheduled`), `triggered_by`;
- status (`running`, `succeeded`, `partial`, `failed`), start and finish times;
- fetched, inserted, updated, unchanged and rejected counts;
- `errors` (jsonb, the first 50 rejected rows with reasons);
- `coverage_from`, `coverage_to` (`005_sync_coverage.sql`): stay dates the run fully loaded. Set by
  Guesty runs; the dashboard uses Guesty data only inside these dates.

## Common tasks

| Task | How |
|------|-----|
| Reset the local database | Stop the server, delete `.data/`, start again |
| Inspect PGlite data | Use the app's pages, or point `DATABASE_URL` at a real PostgreSQL for psql access |
| Move to a PostgreSQL server | Create an empty database, set `DATABASE_URL`, start the app (it migrates and seeds). Moving existing PGlite data: `pg_dump` is not available for PGlite; re-sync from PriceLabs and re-create users |
| Add a column | New file `db/migrations/005_….sql` |
