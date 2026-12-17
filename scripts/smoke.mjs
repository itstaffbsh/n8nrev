#!/usr/bin/env node
/**
 * End-to-end smoke test over HTTP against a running server with a FRESH demo database.
 *
 *   SMOKE_BASE_URL=http://localhost:3100 SMOKE_PASSWORD=<SEED_DEMO_PASSWORD> SMOKE_CRON_SECRET=<CRON_SECRET> node scripts/smoke.mjs
 *
 * It changes data (creates a user, a forecast, runs syncs, locks an account), so never point it
 * at a database you care about. See docs/TESTING.md.
 */

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3100'
const PASSWORD = process.env.SMOKE_PASSWORD
const CRON = process.env.SMOKE_CRON_SECRET
if (!PASSWORD) {
  console.error('Set SMOKE_PASSWORD to the server\'s SEED_DEMO_PASSWORD')
  process.exit(2)
}

let passed = 0
const failures = []
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    failures.push(name)
    console.log(`  FAIL ${name}\n       ${error.message}`)
  }
}
function expect(cond, message) {
  if (!cond) throw new Error(message)
}

class Client {
  cookie = null
  async request(method, path, { body, headers = {}, raw = false } = {}) {
    const h = { Origin: BASE, ...headers }
    if (this.cookie) h.Cookie = this.cookie
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json'
    const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), redirect: 'manual' })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) {
      const pair = setCookie.split(';')[0]
      this.cookie = pair.endsWith('=') ? null : pair
    }
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, json, text }
  }
  get(path) { return this.request('GET', path) }
  post(path, body, opts) { return this.request('POST', path, { body, ...opts }) }
  patch(path, body) { return this.request('PATCH', path, { body }) }
}

async function login(email, password = PASSWORD) {
  const c = new Client()
  const r = await c.post('/api/auth/login', { email, password })
  expect(r.status === 200, `login ${email}: ${r.status} ${r.text}`)
  return c
}

console.log(`Smoke test against ${BASE}\n`)
const anon = new Client()

console.log('Access control')
await check('pages redirect to /login when signed out', async () => {
  const r = await anon.get('/forecast')
  expect(r.status === 307 && r.headers.get('location')?.includes('/login?next=%2Fforecast'), `got ${r.status} ${r.headers.get('location')}`)
})
await check('APIs return 401 when signed out', async () => {
  expect((await anon.get('/api/users')).status === 401, 'expected 401')
  expect((await anon.get('/api/dashboard')).status === 401, 'expected 401')
})
await check('login page sends a nonce CSP and security headers', async () => {
  const r = await anon.get('/login')
  const csp = r.headers.get('content-security-policy') ?? ''
  expect(r.status === 200, `status ${r.status}`)
  expect(/script-src 'self' 'nonce-[\w+/=-]+' 'strict-dynamic'/.test(csp), `CSP: ${csp}`)
  expect(csp.includes("frame-ancestors 'none'"), 'frame-ancestors missing')
  expect(r.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options missing')
  expect(r.headers.get('x-content-type-options') === 'nosniff', 'nosniff missing')
  expect(!r.headers.get('x-powered-by'), 'X-Powered-By leaked')
})
await check('wrong credentials get one generic message', async () => {
  const a = await anon.post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever-1' })
  const b = await anon.post('/api/auth/login', { email: 'viewer@example.com', password: 'whatever-1' })
  expect(a.status === 401 && b.status === 401 && a.json.error === b.json.error, `${a.status}/${b.status}`)
})

console.log('CSRF')
await check('cross-site POST is rejected', async () => {
  const r = await anon.request('POST', '/api/auth/login', { body: { email: 'admin@example.com', password: PASSWORD }, headers: { Origin: 'https://evil.example' } })
  expect(r.status === 403, `got ${r.status}`)
})
await check('form-encoded POST is rejected', async () => {
  const r = await anon.request('POST', '/api/auth/login', { body: 'email=admin@example.com', raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
  expect(r.status === 415 || r.status === 400, `got ${r.status}`)
})

console.log('Roles')
const viewer = await login('viewer@example.com')
const ubud = await login('viewer.ubud@example.com')
const analyst = await login('analyst@example.com')
const admin = await login('admin@example.com')
const superAdmin = await login('superadmin@example.com')
await check('viewer can read the dashboard but not users, audit or forecast edits', async () => {
  expect((await viewer.get('/api/dashboard')).status === 200, 'dashboard')
  expect((await viewer.get('/api/users')).status === 403, 'users')
  expect((await viewer.get('/api/audit')).status === 403, 'audit')
  expect((await viewer.post('/api/forecasts', { targetMonth: '2027-01-01' })).status === 403, 'generate')
  const page = await viewer.get('/users')
  expect(page.status === 307 && page.headers.get('location')?.includes('/access-denied'), `users page ${page.status}`)
})
await check('area-limited viewer only sees their areas', async () => {
  const r = await ubud.get('/api/dashboard/filters')
  const areas = r.json.areas ?? []
  expect(r.status === 200 && areas.length > 0 && areas.every((a) => ['Ubud', 'Tegallalang'].includes(a.area)), JSON.stringify(areas))
  expect((await ubud.get('/api/forecasts')).status === 403, 'forecasts should be blocked')
})
await check('admin cannot run a sync (super admin only)', async () => {
  expect((await admin.post('/api/integrations/pricelabs/sync', {})).status === 403, 'expected 403')
})

console.log('Users')
let invitePath
await check('admin creates an analyst and gets a one-time invite link', async () => {
  const r = await admin.post('/api/users', { email: 'smoke.analyst@example.com', name: 'Smoke Analyst', role: 'analyst', areaAccess: null })
  expect(r.status === 201 && r.json.setupPath?.startsWith('/reset-password?token='), `${r.status} ${r.text}`)
  invitePath = r.json.setupPath
})
await check('admin cannot create an admin', async () => {
  const r = await admin.post('/api/users', { email: 'smoke.admin@example.com', name: 'Smoke Admin', role: 'admin', areaAccess: null })
  expect(r.status === 403, `got ${r.status}`)
})
const NEW_PASSWORD = 'Smoke-test-2026!'
await check('invite link sets the password once', async () => {
  const token = new URL(invitePath, BASE).searchParams.get('token')
  expect((await anon.post('/api/auth/password', { token, password: 'weak' })).status === 400, 'weak password accepted')
  expect((await anon.post('/api/auth/password', { token, password: NEW_PASSWORD })).status === 200, 'set failed')
  expect((await anon.post('/api/auth/password', { token, password: NEW_PASSWORD })).status === 400, 'token reusable')
  await login('smoke.analyst@example.com', NEW_PASSWORD)
})
await check('5 wrong passwords lock the account (423 even with the right one)', async () => {
  for (let i = 0; i < 5; i += 1) await anon.post('/api/auth/login', { email: 'smoke.analyst@example.com', password: `wrong-${i}-xx` })
  const r = await anon.post('/api/auth/login', { email: 'smoke.analyst@example.com', password: NEW_PASSWORD })
  expect(r.status === 423, `got ${r.status}`)
})

console.log('Forecast workflow')
let id
let rev
const refresh = async (c = analyst) => {
  const r = await c.get(`/api/forecasts/${id}`)
  expect(r.status === 200, `detail ${r.status}`)
  rev = r.json.forecast.current.id
  return r.json.forecast
}
await check('analyst generates the upcoming month (only that month)', async () => {
  expect((await analyst.post('/api/forecasts', { targetMonth: '2027-03-01' })).status === 400, 'non-upcoming month accepted')
  const r = await analyst.post('/api/forecasts', { targetMonth: '2027-01-01' })
  expect(r.status === 201, `${r.status} ${r.text}`)
  id = r.json.id
  const d = await refresh()
  expect(d.status === 'draft' && d.revisions.length === 1 && d.revisions[0].kind === 'system', 'not a draft with a system revision')
})
await check('adjusting needs a reason; a stale revision is rejected', async () => {
  const values = { roomNights: 1000, adr: 3_100_000, reservations: 280 }
  const noReason = await analyst.post(`/api/forecasts/${id}/values`, { ...values, reason: 'short', expectedRevisionId: rev, mode: 'adjust' })
  expect(noReason.status === 400, `no reason: ${noReason.status}`)
  const ok = await analyst.post(`/api/forecasts/${id}/values`, { ...values, reason: 'Two wedding groups confirmed in Uluwatu', expectedRevisionId: rev, mode: 'adjust' })
  expect(ok.status === 200, `adjust: ${ok.status} ${ok.text}`)
  const stale = await analyst.post(`/api/forecasts/${id}/values`, { ...values, roomNights: 990, reason: 'Second edit on an old copy', expectedRevisionId: rev, mode: 'adjust' })
  expect(stale.status === 409, `stale: ${stale.status}`)
  await refresh()
})
await check('submit, then the submitter cannot approve, a second approver can', async () => {
  expect((await admin.post(`/api/forecasts/${id}/workflow`, { action: 'submit', expectedRevisionId: rev })).status === 200, 'submit')
  expect((await admin.post(`/api/forecasts/${id}/workflow`, { action: 'approve', expectedRevisionId: rev })).status === 403, 'self-approval allowed')
  expect((await analyst.post(`/api/forecasts/${id}/workflow`, { action: 'approve', expectedRevisionId: rev })).status === 403, 'analyst approved')
  expect((await superAdmin.post(`/api/forecasts/${id}/workflow`, { action: 'approve', expectedRevisionId: rev })).status === 200, 'approve')
  expect((await refresh()).status === 'approved', 'not approved')
})
await check('override keeps the approved version and needs a reason', async () => {
  const body = { roomNights: 950, adr: 3_000_000, reservations: 270, reason: 'Flight cancellations from Perth announced', expectedRevisionId: rev, mode: 'override' }
  expect((await analyst.post(`/api/forecasts/${id}/values`, body)).status === 403, 'analyst override')
  const r = await admin.post(`/api/forecasts/${id}/values`, body)
  expect(r.status === 200, `override ${r.status} ${r.text}`)
  const d = await refresh()
  expect(d.status === 'overridden' && d.approved && d.approved.id !== d.current.id, 'approved version lost')
  expect(d.revisions.map((x) => x.kind).join(',') === 'system,adjustment,override', d.revisions.map((x) => x.kind).join(','))
})
await check('comments are stored and escaped on render', async () => {
  const r = await analyst.post(`/api/forecasts/${id}/comments`, { body: '<img src=x onerror=alert(1)> checked with sales' })
  expect(r.status === 200 || r.status === 201, `comment ${r.status}`)
  const page = await analyst.get(`/forecast/${id}`)
  expect(page.status === 200 && !page.text.includes('<img src=x onerror') && page.text.includes('&lt;img src=x onerror'), 'comment not escaped')
})

console.log('PriceLabs sync')
await check('super admin runs a manual sync; bad rows are rejected with reasons', async () => {
  const r = await superAdmin.post('/api/integrations/pricelabs/sync', {})
  expect(r.status === 200 && r.json.rejected > 0 && r.json.errors.length === r.json.rejected, `${r.status} ${r.text.slice(0, 200)}`)
})
await check('scheduled sync needs the cron secret', async () => {
  const bad = await anon.request('POST', '/api/integrations/pricelabs/scheduled', { headers: { Authorization: 'Bearer wrong' } })
  expect(bad.status === 401 || bad.status === 404, `bad secret ${bad.status}`)
  if (CRON) {
    const ok = await anon.request('POST', '/api/integrations/pricelabs/scheduled', { headers: { Authorization: `Bearer ${CRON}` } })
    expect(ok.status === 200 && ok.json.inserted === 0, `scheduled ${ok.status} ${ok.text.slice(0, 200)}`)
  }
})

console.log('Audit')
await check('audit log records sign-ins, user changes, forecast decisions and syncs', async () => {
  const r = await admin.get('/api/audit?limit=200')
  const actions = new Set(r.json.entries.map((e) => e.action))
  for (const a of ['auth.login', 'auth.login_failed', 'auth.account_locked', 'user.created', 'auth.password_set', 'forecast.generated', 'forecast.adjusted', 'forecast.approved', 'forecast.overridden', 'integration.sync']) {
    expect(actions.has(a), `missing ${a} (have: ${[...actions].join(', ')})`)
  }
})

console.log('Sessions')
await check('logout ends the session on the server', async () => {
  const c = await login('viewer@example.com')
  const cookie = c.cookie
  expect((await c.post('/api/auth/logout', {})).status === 200, 'logout')
  const replay = new Client()
  replay.cookie = cookie
  expect((await replay.get('/api/dashboard')).status === 401, 'old cookie still works')
})

console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
