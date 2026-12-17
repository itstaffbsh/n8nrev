# Security

How the app protects accounts and data, where each control lives in the code, and what to do
when deploying it.

## Authentication

| Control | Implementation | Code |
|---------|----------------|------|
| Password hashing | scrypt (N=2^15, r=8, p=1), 16-byte random salt, constant-time compare | `server/auth/password.ts` |
| Password policy | 10–128 chars, letters plus a number or symbol, not a common password, not the email name. Checked in the browser for feedback and on the server for enforcement | `lib/auth/password-policy.ts` |
| No user enumeration | The same "Invalid email or password." for unknown emails, wrong passwords and deactivated users. Unknown emails still run a dummy hash, so response time does not reveal them | `api/auth/login` |
| Brute force | 5 wrong passwords lock the account for 15 minutes (`auth.account_locked` in the audit log). Rate limits: 30 sign-in attempts per IP and 10 per email per 15 minutes | `api/auth/login`, `server/auth/rate-limit.ts` |
| Sessions | 32-byte random token in a cookie. The database stores only its SHA-256 hash. Expire after 120 min idle or 12 h at most. Rotated at sign-in (prevents session fixation) | `server/auth/session.ts` |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Path=/`. In production: `Secure` and named `__Host-vp_session` (cannot be set by subdomains) | `lib/auth/cookie.ts` |
| Sign-out | Deletes the session on the server; the old cookie stops working | `api/auth/logout` |
| Changes that end sessions | Password change (other devices), password reset, deactivation, role or area change | `server/users/service.ts` |
| Invite and reset links | One-time token, stored hashed, valid 72 h (invite) or 1 h (reset). A new link cancels the previous one | `server/auth/tokens.ts` |
| First admin | Never hardcoded. Without demo users, the first Super Admin gets a one-time setup link printed to the server log | `server/db/seed.ts` |

## Authorization (RBAC)

The permission matrix in `src/lib/auth/permissions.ts` is the single source of truth.

| Permission | Super Admin | Admin | Analyst | Viewer |
|------------|:-:|:-:|:-:|:-:|
| View dashboard and forecasts | ✓ | ✓ | ✓ | ✓ |
| Generate, adjust, submit, comment on forecasts | ✓ | ✓ | ✓ | |
| Approve, return, override forecasts | ✓ | ✓ | | |
| View and manage users | ✓ | ✓ (Analysts and Viewers only) | | |
| View audit log, view data sync | ✓ | ✓ | | |
| Run data syncs | ✓ | | | |

Enforcement is on the server, in layers:

1. `proxy.ts`: no session cookie → redirect to sign-in (pages) or 401 (APIs). A fast first filter only.
2. Every page calls `requireUser()` / `requirePermission()`. Every API uses `withApi({ permission })`,
   which validates the session against the database and checks the role.
3. Services enforce business rules that depend on data:
   - you cannot approve your own submission;
   - Admins cannot manage Admins;
   - no one can change their own role or deactivate themselves;
   - the last active Super Admin cannot be removed;
   - area-limited users only get their areas' data and cannot open portfolio forecasts.

The browser hides buttons a user cannot use, but that is only for convenience; the server always decides.

## Request protection

| Threat | Protection |
|--------|------------|
| CSRF | Every state-changing API requires an `Origin` header matching the host (403 otherwise) and a JSON content type (415 otherwise), which HTML forms cannot send. Session cookie is `SameSite=Lax` |
| XSS | React escapes all output; no `dangerouslySetInnerHTML`. Content Security Policy with a fresh nonce per request: `script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`. Comments containing HTML are stored as text and shown escaped (checked by the smoke test) |
| Injection | All SQL uses parameters (`$1`, `$2`…), never string concatenation of input. All input is validated with zod: types, ranges, lengths, allowed characters, enums, UUIDs |
| Clickjacking | `X-Frame-Options: DENY` and `frame-ancestors 'none'` |
| Other headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment off), `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`. HSTS in production. `X-Powered-By` removed |
| API abuse | Per-user rate limits on write endpoints (e.g. 10 forecast generations, 3 syncs per minute) |
| Information leaks | Errors return a generic message; details are logged on the server. API responses are `Cache-Control: private, no-store`. The PriceLabs key never appears in errors or logs |
| Open redirect | `?next=` after sign-in only accepts same-site paths (`lib/safe-redirect.ts`) |
| Secrets | Only in environment variables, validated at start (`server/config.ts`). None uses `NEXT_PUBLIC_`, so none reaches the browser. Server code imports `server-only`, so the build fails if it is ever bundled for the browser |
| Scheduled sync endpoint | Requires `Authorization: Bearer <CRON_SECRET>`, compared in constant time. Disabled when `CRON_SECRET` is unset |

## Audit trail

`audit_log` records who did what, when, from which IP, and the details:

- sign-ins and failed sign-ins (with the reason), lockouts, password changes;
- user creation, role, area and status changes, reset links;
- forecast generation, adjustments and overrides (with before/after values and reason),
  submissions, approvals, returns, comments;
- data syncs with their counts.

The app has no way to edit or delete audit entries. Admins see the log at `/audit`.
For extra protection in production, give the app's database user no `UPDATE`/`DELETE` rights on
`audit_log` (see [DEPLOYMENT.md](DEPLOYMENT.md)).

## Deployment checklist

- [ ] Serve only over HTTPS (needed for the `Secure` cookie and HSTS).
- [ ] Run behind a reverse proxy that **overwrites** `X-Forwarded-For` and `X-Forwarded-Host`.
  Rate limits and audit IPs use these headers, so they must not come straight from clients.
- [ ] `SEED_DEMO_USERS=false` (the default in production). Set `BOOTSTRAP_ADMIN_EMAIL`, open the
  setup link from the server log, then create the other users in the app.
- [ ] Generate a long random `CRON_SECRET`, or leave it empty to disable scheduled syncs.
- [ ] Use a PriceLabs key from the account owner, stored only in the server's secret store.
- [ ] Back up the database ([DEPLOYMENT.md](DEPLOYMENT.md)).
- [ ] Run `npm audit` on each release.

## Known gaps

- Rate limits are in memory: they reset on restart and are per instance. Use a shared store
  (e.g. Redis) before running several instances.
- No multi-factor authentication. TOTP for Admins and Super Admins would be the next step.
- No email service: reset links are passed on by an admin, so that admin must share them securely.
- `style-src` allows `'unsafe-inline'` because the chart library uses inline style attributes.
  Scripts are fully nonce-restricted; inline styles are a much smaller risk.
