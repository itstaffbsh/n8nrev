# Testing

## Automated tests: `npm test`

Vitest, 73 tests, about 8 seconds. No server or database setup needed: integration tests use an
in-memory PostgreSQL (PGlite) with the same migrations and seed data as the app.

| File | Covers |
|------|--------|
| `tests/unit/metrics.test.ts` | Night-by-night revenue split across months; bookable nights for villas that go live mid-month; cancelled stays; KPI formulas (ADR, OCC in points, RevPAR, lead time, cancellation rate); division by zero; partial-month flag; fixed country colors |
| `tests/unit/period.test.ts` | Period and comparison rules (month vs previous month, year-to-date vs same dates last year, custom ranges); rejection of future and too-long periods; filter validation, including malicious input |
| `tests/unit/forecast-engine.test.ts` | Only bookings known on the as-of date are used (late bookings, cancellations at the right time); clamps; no forecasts for started months; internal consistency; backtest accuracy on demo data |
| `tests/unit/auth.test.ts` | Permission matrix; who can manage whom; password hashing and policy; token format; rate limiting; open-redirect protection |
| `tests/unit/pricelabs-mapper.test.ts` | PriceLabs row mapping; 10 kinds of invalid rows rejected with reasons; blocks skipped; channel names normalized and sanitized |
| `tests/integration/workflows.test.ts` | Seed; generate (upcoming month only, no duplicates); adjustments need a reason; stale edits rejected (409); submit, return, approve; no self-approval; overrides keep the approved version; audit entries; user rules (Admins can't create Admins, duplicate emails, unknown areas, last Super Admin, self-demotion); deactivation ends sessions; PriceLabs sync idempotency |

## Smoke test: `scripts/smoke.mjs`

22 end-to-end checks over HTTP against a running server: real cookies, headers, redirects and
pages. **It changes data, so run it only against a fresh, throwaway database.**

> **Stop `npm run dev` before `npm run build`.** Both use the `.next` folder. Building while the
> dev server runs leaves it in a broken state where every page reloads endlessly ("HMR hash
> mismatch"). If that happens: stop the dev server, delete `.next`, and start it again.

```powershell
npm run build
$env:PGLITE_DATA_DIR = '.data/smoke'; $env:SEED_DEMO_USERS = 'true'   # SEED_DEMO_PASSWORD and CRON_SECRET from .env.local
npx next start -p 3100
# in another terminal:
$env:SMOKE_BASE_URL = 'http://localhost:3100'; $env:SMOKE_PASSWORD = '<SEED_DEMO_PASSWORD>'; $env:SMOKE_CRON_SECRET = '<CRON_SECRET>'
node scripts/smoke.mjs
# afterwards: stop the server and delete .data/smoke
```

What it checks:

- **Access:**
  - redirects and 401s when signed out;
  - one generic sign-in error;
  - CSP nonce and security headers.
- **CSRF:** cross-site and form-encoded POSTs are rejected.
- **Roles:**
  - Viewer blocked from users, audit and forecast edits;
  - area-limited Viewer sees only their areas;
  - Admin cannot sync.
- **Users:**
  - invite link works once, and weak passwords are refused;
  - Admin cannot create Admins;
  - 5 wrong passwords lock the account.
- **Forecasts:**
  - generate (upcoming month only);
  - adjust with a reason; stale edits are refused;
  - no self-approval;
  - override keeps the approved version;
  - HTML in comments is escaped on the page.
- **Sync:**
  - manual sync rejects bad rows;
  - scheduled sync needs the secret and changes nothing on a second run.
- **Audit:** each kind of event is recorded.
- **Sessions:** logout invalidates the cookie on the server.

## Last results (10 Dec 2026)

| Check | Result |
|-------|--------|
| `npm test` | 73 passed |
| `node scripts/smoke.mjs` against `next start` | 22 passed |
| `npm run typecheck` / `npm run lint` | No errors, no warnings |
| `npm run build` | Succeeds, no warnings |
| `npm audit` | 0 vulnerabilities |

## Not covered

- Browser UI tests (clicking through pages). The pages were checked manually and by the smoke test's HTML checks.
- The live PriceLabs client against a real account.
- Load testing.
