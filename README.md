# Villa Performance & Revenue Forecasting Dashboard

Internal web app for a villa portfolio:

- **Dashboard:** RSV, Revenue, ADR, RevPAR, RNS, OCC, Lead Time and cancellations, with filters
  (year, month, date range, bedrooms, city, area, source, villa) and trend, mix and ranking charts.
- **Monthly forecasting:** a transparent system forecast (on-the-books × pickup + seasonal
  baseline). Actual, OTB, System, Adjusted and Approved stay separate. Every change has a reason
  and an author. Workflow: Draft → Under Review → Approved → Overridden, with comments and full
  revision history.
- **Users and roles:** Super Admin, Admin, Analyst, Viewer, optionally limited to some areas.
  Enforced on the server for every page and API call.
- **Audit log** of sign-ins, user changes, forecast decisions and data syncs.
- **PriceLabs sync** (villas and reservations) with row-level validation and a run history.
  It runs against a built-in **mock PriceLabs account (dummy data)** until an API key is configured.

**Status:** all 7 milestones are done, running on dummy data. Read
[Known limitations](#known-limitations) before using it with real data.

## Run locally

Requirements: Node.js 20.9 or later (developed on Node 26).

```bash
cp .env.example .env.local     # then set SEED_DEMO_PASSWORD (10+ chars, letters + a number or symbol)
npm install
npm run dev                    # http://localhost:3000
```

On first start the app creates its database (embedded PostgreSQL in `.data/pglite`) and seeds
it with dummy bookings for 72 villas from January 2024 onwards, the demo users and 4 example forecasts.

On this Windows machine Node.js is a portable install that is not on PATH. Double-click
`dev.cmd`, or run `.\dev.cmd`, to start the server.

### Demo logins

Every demo user has the password set in `SEED_DEMO_PASSWORD` in `.env.local`.

| Email | Role | Notes |
|-------|------|-------|
| superadmin@example.com | Super Admin | Everything, including running data syncs |
| admin@example.com | Admin | Users (analysts and viewers), approvals, audit log |
| analyst@example.com | Analyst | Generates, adjusts and submits forecasts |
| analyst2@example.com | Analyst | A second analyst, to try concurrent edits |
| viewer@example.com | Viewer | Read only |
| viewer.ubud@example.com | Viewer | Limited to the Ubud and Tegallalang areas |
| former.analyst@example.com | Analyst | Deactivated; cannot sign in |

To start over with a fresh database, stop the server and delete the `.data` folder.

### Commands

| Command | What it does |
|---------|--------------|
| `npm run dev` | Development server with hot reload |
| `npm run build` / `npm start` | Production build / serve it |
| `npm test` | Unit and integration tests (Vitest, in-memory PostgreSQL) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `node scripts/smoke.mjs` | End-to-end HTTP checks against a running server ([docs/TESTING.md](docs/TESTING.md)) |

## Environment variables

All are server-side only; none is exposed to the browser. See `.env.example`.

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | – | PostgreSQL server. Empty = embedded PGlite in `PGLITE_DATA_DIR` |
| `PGLITE_DATA_DIR` | `.data/pglite` | Embedded database folder |
| `DATA_AS_OF` | `2026-12-10` | "Today" for the dummy data: nights after it are on-the-books, not actuals |
| `SEED_DEMO_PASSWORD` | – | Password for the demo users. Without it, no demo users are created |
| `SEED_DEMO_USERS` | `true` outside production | Seed demo users on first start |
| `BOOTSTRAP_ADMIN_EMAIL` | `admin@example.com` | Without demo users: first Super Admin; a one-time setup link is printed to the server log |
| `SESSION_IDLE_MINUTES` / `SESSION_MAX_HOURS` | `120` / `12` | Session timeouts |
| `PRICELABS_API_KEY` | – | PriceLabs Customer API key. Empty = mock account with dummy data |
| `PRICELABS_API_BASE_URL` | `https://api.pricelabs.co` | |
| `CRON_SECRET` | – | Bearer secret for the scheduled-sync endpoint. Empty = endpoint disabled |

## Folder structure

```
db/migrations/              Numbered SQL migrations, applied automatically on start
scripts/smoke.mjs           End-to-end HTTP smoke test
tests/                      unit/ (pure logic), integration/ (services against in-memory PostgreSQL)
src/
  proxy.ts                  Sign-in gate for every request + per-request CSP nonce
  app/
    login/, reset-password/ Public pages
    (app)/                  Signed-in pages: dashboard, forecast, users, audit, integrations, account
    api/                    JSON API (see docs/API.md)
  components/               UI only: ui/, charts/, dashboard/, forecast/, users/, audit/, auth/, layout/
  lib/                      Shared by server and browser, no secrets: types, zod schemas,
                            permission matrix, formatting
  server/                   Server-only (guarded with `server-only`)
    config.ts               Validated environment config
    api.ts                  withApi(): CSRF check, session, permission, rate limit, error handling
    auth/                   Passwords, sessions, tokens, rate limiting
    db/                     Connection (PGlite or PostgreSQL), migrations, seed
    data/                   Performance data repository + dummy data generator
    dashboard/              Period rules and metric calculations
    forecast/               Forecast engine (pure) and workflow service
    users/                  User management rules
    integrations/pricelabs/ API client, mock client, validation/mapping, sync
    audit.ts                Audit trail writer
docs/                       Detailed documentation
```

## Documentation

| Document | Contents |
|----------|----------|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit together, design decisions, technical risks |
| [METRICS.md](docs/METRICS.md) | How every KPI is calculated |
| [FORECASTING.md](docs/FORECASTING.md) | Forecast method with a worked example, workflow, permissions |
| [DATABASE.md](docs/DATABASE.md) | Schema, constraints, migrations |
| [API.md](docs/API.md) | Every endpoint, permissions and errors |
| [SECURITY.md](docs/SECURITY.md) | Authentication, RBAC, CSRF, XSS, headers, audit trail, checklist |
| [PRICELABS.md](docs/PRICELABS.md) | What PriceLabs provides, field mapping, gaps, going live |
| [TESTING.md](docs/TESTING.md) | Automated tests and the smoke test |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production setup, Docker, scheduled sync, backups |

## Known limitations

- **PriceLabs live mode has not been tested against a real account** (no API key was available).
  The client follows PriceLabs' published API docs, and everything else was tested with the
  mock account. See [docs/PRICELABS.md](docs/PRICELABS.md).
- **PriceLabs does not provide guest country.** Synced bookings show "Unknown" until a PMS feed is added.
- **No email service.** Invite and password-reset links are shown to the admin who creates them,
  to pass on securely.
- **Single server instance.** Login rate limits are in memory, and the embedded database
  (PGlite) is single-process. To run several instances, use PostgreSQL (`DATABASE_URL`) and a
  shared rate-limit store.
- **"Today" is fixed** by `DATA_AS_OF` to match the dummy data. Real data needs a rolling as-of
  date (see [Remaining work](#remaining-work)).
- **Forecasts cover the whole portfolio.** Users limited to some areas cannot open them.
- **IDR only.** Bookings in other currencies are rejected by the sync, with the reason logged.
- **Owner blocks are not modelled.** Bookable nights = every night a villa is live.

## Remaining work

1. Connect a real PriceLabs key, run a sync and check the [verification list](docs/PRICELABS.md#going-live-checklist).
2. Switch "today" from `DATA_AS_OF` to the current date (Bali time) once live data flows.
3. Add an email provider for invite and reset links.
4. Add a PMS feed for guest country and owner blocks if those metrics are needed.
5. Use a shared rate-limit store (e.g. Redis) before running more than one server instance.
6. Optional: per-area forecasts, CSV export.

## Roadmap

| # | Milestone | Status |
|---|-----------|--------|
| 1 | Project foundation | Done |
| 2 | Dashboard UI & dummy data | Done |
| 3 | Authentication, users, RBAC, audit log | Done |
| 4 | Forecasting engine & collaboration | Done |
| 5 | PostgreSQL | Done (embedded PGlite by default, any PostgreSQL via `DATABASE_URL`) |
| 6 | PriceLabs integration | Done against the mock account; live account untested |
| 7 | Testing & production readiness | Done (73 automated tests, 22 smoke checks) |
