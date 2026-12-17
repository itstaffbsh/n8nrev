# Architecture

## Overview

```
Browser
  │  every request
  ▼
proxy.ts ── no session cookie → /login or 401 · CSP nonce on every response
  │
  ├─ Pages (server components, src/app/(app)/*)      requireUser / requirePermission
  └─ API   (src/app/api/*)                            withApi: CSRF · session · permission · rate limit
          │
          ▼
  Services (src/server/*)  ── business rules and permission checks that depend on data
    dashboard/   period rules + metric calculations (pure functions)
    forecast/    engine (pure) + workflow service
    users/       user management rules
    integrations/pricelabs/  client (live or mock) → mapper (validate) → sync (one transaction)
    audit.ts     audit trail
          │
          ▼
  Database (src/server/db)  PGlite (embedded) or PostgreSQL via DATABASE_URL
```

## Design decisions

- **All calculations run on the server.** Pages receive finished numbers; chart components only
  draw. The browser never sees raw reservations.
- **One permission matrix** (`src/lib/auth/permissions.ts`), used by the server for
  enforcement and by the browser only to hide buttons.
- **Server-only code** in `src/server/**` imports `server-only`, so the build fails if it ends up
  in browser code. Secrets are read only in `server/config.ts`.
- **Validation at every boundary** with zod. The schemas in `src/lib` are shared, so the browser
  shows the same errors the server enforces.
- **Dashboard filters live in the URL**, so views can be bookmarked and shared, and the back
  button works.
- **The app's own data model** (`Villa`, `Reservation`) is separate from PriceLabs' format.
  The mapper converts and validates, so dashboards and forecasts never depend on an external API.
- **Performance data is cached in memory** per process (a few MB for 72 villas) and refreshed
  after each sync. Metric calculation over the cached data takes milliseconds.
- **Forecasts are append-only:**
  - the system forecast is stored once;
  - each change is a new revision with a reason;
  - status changes are events;
  - nothing is updated in place except the forecast's current and approved pointers and its status.
- **Embedded PostgreSQL by default** (PGlite), so the app runs with `npm run dev` and nothing
  else installed. It is the same SQL as a PostgreSQL server.

## Pages

| Path | Who | Purpose |
|------|-----|---------|
| `/login`, `/reset-password` | Public | Sign in; set a password from an invite or reset link |
| `/dashboard` | Everyone | KPIs, filters, charts, tables (limited to the user's areas) |
| `/forecast`, `/forecast/[id]` | Everyone with all-area access | Forecast list, accuracy check, detail with comparison, methodology, timeline, revisions |
| `/users`, `/users/[id]` | Admin+ | Manage users and roles, invite and reset links, per-user activity |
| `/audit` | Admin+ | Audit log, filterable |
| `/integrations` | Admin+ (sync: Super Admin) | PriceLabs mode, sync history and errors, field mapping |
| `/account` | Everyone | Profile, permissions, change password |

## Technical risks

1. **PriceLabs data coverage:** there is no guest country, and revenue can be "NA" for some PMSs.
   The live client is untested. See [PRICELABS.md](PRICELABS.md).
2. **Scale:** in-memory metric calculation suits hundreds of villas. Far beyond that, daily
   aggregate tables in PostgreSQL would be needed.
3. **Single instance:** in-memory rate limits; PGlite is single-process.
4. **Owner blocks** are not modelled, so occupancy can be understated for villas with many blocks.
5. **Fixed as-of date** (`DATA_AS_OF`) suits demo data; live data needs a rolling "today".
