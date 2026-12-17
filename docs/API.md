# API

JSON over HTTPS, served by Next.js route handlers in `src/app/api`. The app's own pages use it;
there is no public API.

## Conventions

- **Authentication:** session cookie from `POST /api/auth/login`. Without it, 401.
- **Writes** (POST/PATCH) must send `Origin` matching the host and `Content-Type: application/json`.
  Otherwise the response is 403 or 415 (CSRF protection).
- **Errors:** `{ "error": "message", "details"?: [{ "field": "reason", "message": "…" }] }`.
- **Status codes:**

  | Code | Meaning |
  |------|---------|
  | 400 | Invalid input |
  | 401 | Not signed in |
  | 403 | Not allowed |
  | 404 | Not found |
  | 409 | Conflict: someone else changed it, or the status does not allow the action |
  | 415 | Not JSON |
  | 422 | No data for the period |
  | 423 | Account locked |
  | 429 | Rate limited |
  | 500 | Unexpected error; details are only in the server log |
  | 502 | PriceLabs failed |

- Responses are `Cache-Control: private, no-store`.

## Authentication

| Endpoint | Access | Body / result |
|----------|--------|---------------|
| `POST /api/auth/login` | Public | `{ email, password }` → sets the session cookie. 401 generic error, 423 locked, 429 too many attempts |
| `POST /api/auth/logout` | Signed in | Ends the session |
| `POST /api/auth/password` | Public (token is the proof) | `{ token, password }`: sets a password from an invite or reset link, signs out all sessions |
| `POST /api/account/password` | Signed in | `{ currentPassword, newPassword }`: signs out other sessions |

## Dashboard (`dashboard:view`)

Results are limited to the user's areas when the account has area access set.

**`GET /api/dashboard`** returns the dashboard for the given filters. All filters are optional.

| Param | Example | Rules |
|-------|---------|-------|
| `year`, `month` | `2026`, `3` | Integers; month 1–12. `year=all` = from the start of the data to the as-of date (month ignored, no comparison period) |
| `from`, `to` | `2026-03-01`, `2026-03-31` | Real `YYYY-MM-DD` dates, both or neither, `from ≤ to`, max 3 years. Wins over year/month |
| `bedrooms` | `3` | Integer |
| `city`, `area`, `source` | `Badung` | Letters, numbers, spaces and `. & ' ( ) -`, max 80 characters |
| `villa` | `V012` | Villa id |

Result: `DashboardData` (`src/lib/dashboard/types.ts`), with these fields:
- `period` and `kpis[]` (value, previous, change, unit);
- `trend[]`, `sources[]` and `countries[]`;
- top villas, revenue by area and villa count.

It returns 422 when the period has no actual data yet.

**`GET /api/dashboard/filters`** returns the values available for the filters.

## Forecasts

| Endpoint | Permission | Body / result |
|----------|------------|---------------|
| `GET /api/forecasts` | `forecast:view` | List, upcoming month, lead days, backtest |
| `POST /api/forecasts` | `forecast:edit` | `{ targetMonth: "2027-01-01" }`. Upcoming month only. 201 `{ id }`; 409 if it exists |
| `GET /api/forecasts/:id` | `forecast:view` | `{ forecast }`: system, OTB, current, approved, actual, inputs, revisions, timeline, allowed actions |
| `POST /api/forecasts/:id/values` | `forecast:edit` | Fields: `roomNights`, `adr`, `reservations`, `reason` (10+ chars), `expectedRevisionId`, `mode`. `mode` is `adjust` (drafts) or `override` (approved; approvers only). 409 if the revision is stale |
| `POST /api/forecasts/:id/workflow` | `forecast:edit` | `{ action: "submit" \| "approve" \| "return", expectedRevisionId, note? }`. Approve and return need `forecast:approve`; return needs a note. You cannot approve your own submission |
| `POST /api/forecasts/:id/comments` | `forecast:edit` | `{ body }`, 1–2000 characters |

Users with area-limited access get 403 on all forecast endpoints (forecasts cover the whole portfolio).

## Users

| Endpoint | Permission | Body / result |
|----------|------------|---------------|
| `GET /api/users` | `users:view` | All users (never password hashes) |
| `POST /api/users` | `users:manage` | `{ email, name, role, areaAccess: string[] \| null }` → 201 `{ userId, setupPath }`. `setupPath` is a one-time invite link (72 h) |
| `GET /api/users/:id` | `users:view` | One user |
| `PATCH /api/users/:id` | `users:manage` | Any of `{ name, role, areaAccess, status }`. Role, area or status changes end the user's sessions |
| `POST /api/users/:id/reset-link` | `users:manage` | New one-time link: reset (1 h), or invite if no password set yet |

Admins can only create and manage Analysts and Viewers. You cannot change your own role or
deactivate yourself. The last active Super Admin cannot be removed.

## Audit log (`audit:view`)

**`GET /api/audit`** takes the following parameters and returns `{ entries }`, newest first:

| Param | Values |
|-------|--------|
| `group` | `auth`, `user`, `forecast` or `integration` |
| `actor` | user id |
| `target` | target id |
| `limit` | 1–500, default 100 |
| `before` | entry id, for the next page |

## PriceLabs integration

| Endpoint | Access | Result |
|----------|--------|--------|
| `GET /api/integrations/pricelabs` | `integrations:view` | `{ mode: "mock" \| "live", runs }` |
| `POST /api/integrations/pricelabs/sync` | `integrations:manage` (Super Admin), 3/min | Runs a sync now. Result: `{ status, inserted, updated, unchanged, rejected, errors[] }`. 409 if a sync is already running |
| `POST /api/integrations/pricelabs/scheduled` | `Authorization: Bearer <CRON_SECRET>` | Same, for a scheduler. 404 when `CRON_SECRET` is not set |
