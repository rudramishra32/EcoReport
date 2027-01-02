import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { loadSecurityConfig } from '../backend/src/security-config.js'

const run = promisify(execFile)
const secret = randomBytes(32).toString('hex')
const demoAdmin = { email: 'demo-maintainer@example.invalid', password: randomBytes(18).toString('hex'), role: 'admin' }
const privateAdmin = { email: 'private-maintainer@example.invalid', password: randomBytes(18).toString('hex') }
const unreachable = 'postgresql://test:test@127.0.0.1:1/test'
const privateEnv = {
  NODE_ENV: 'production', ECO_MODE: 'private', SESSION_SECRET: secret,
  DATABASE_URL: unreachable, ADMIN_EMAIL: privateAdmin.email, ADMIN_PASSWORD: privateAdmin.password,
  PRIVATE_USER_EMAILS: 'approved-user@example.invalid',
}

test('unsafe mode/database configurations are rejected', () => {
  assert.throws(() => loadSecurityConfig({ NODE_ENV: 'production' }), /ECO_MODE/)
  assert.throws(() => loadSecurityConfig({ ECO_MODE: 'demo', DATABASE_URL: unreachable }), /must not/)
  assert.throws(() => loadSecurityConfig({ NODE_ENV: 'production', ECO_MODE: 'demo' }), /SESSION_SECRET/)
  assert.throws(() => loadSecurityConfig({ ...privateEnv, DATABASE_URL: '' }), /requires DATABASE_URL/)
  assert.throws(() => loadSecurityConfig({ ...privateEnv, SESSION_SECRET: 'short' }), /SESSION_SECRET/)
  assert.throws(() => loadSecurityConfig({ ...privateEnv, ADMIN_EMAIL: 'admin@ecoreport.in' }), /private email/)
  assert.throws(() => loadSecurityConfig({ ...privateEnv, PRIVATE_USER_EMAILS: 'citizen@ecoreport.in' }), /non-demo/)
})

test('private allowed identities and role checks are explicit; keys are mode-separated', () => {
  const demo = loadSecurityConfig({ ECO_MODE: 'demo', SESSION_SECRET: secret })
  const privateConfig = loadSecurityConfig(privateEnv)
  assert.equal(demo.admin, null)
  assert.equal(demo.databaseUrl, null)
  assert.notDeepEqual(demo.signingKey, privateConfig.signingKey)
  assert.notDeepEqual(demo.vaultKey, privateConfig.vaultKey)
  assert.notDeepEqual(demo.signingKey, demo.vaultKey)
  assert.equal(privateConfig.allows('approved-user@example.invalid', 'user'), true)
  assert.equal(privateConfig.allows('approved-user@example.invalid', 'admin'), false)
  assert.equal(privateConfig.allows('citizen@ecoreport.in', 'user'), false)
  assert.equal(privateConfig.allows(demoAdmin.email, 'admin'), false)
  assert.equal(privateConfig.allows(privateAdmin.email, 'admin'), true)
})

let base, server, appModule
before(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', VERCEL: '', ECO_MODE: 'demo', DATABASE_URL: '', SESSION_SECRET: secret,
    DEMO_ADMIN_EMAIL: demoAdmin.email, DEMO_ADMIN_PASSWORD: demoAdmin.password,
    ADMIN_EMAIL: '', ADMIN_PASSWORD: '', PRIVATE_USER_EMAILS: '',
  })
  appModule = await import('../backend/src/app.js')
  await new Promise(resolve => { server = appModule.app.listen(0, '127.0.0.1', resolve) })
  base = 'http://127.0.0.1:' + server.address().port
})

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  await appModule?.closePool()
})

function request(path, { method = 'GET', body, token } = {}) {
  return fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

test('isolated demo API: browse sample reports, sign up, submit, and deny citizen admin access', async () => {
  const health = await request('/api/health')
  assert.equal(health.status, 200)
  assert.equal((await health.json()).mode, 'demo')
  const reportList = await request('/api/reports')
  assert.equal(reportList.status, 200)
  assert.ok((await reportList.json()).reports.length > 0)
  assert.equal((await request('/api/admin/users')).status, 401)
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { email: 'admin@ecoreport.in', password: 'not-a-valid-password', role: 'admin' } })).status, 401)
  const citizen = { name: 'Synthetic Tester', email: 'tester@example.invalid', password: randomBytes(16).toString('hex') }
  const signup = await request('/api/auth/signup', { method: 'POST', body: { ...citizen, role: 'admin' } })
  assert.equal(signup.status, 201)
  const { user, token } = await signup.json()
  assert.equal(user.role, 'user')
  assert.equal((await request('/api/admin/users', { token })).status, 403)
  assert.equal((await request('/api/analytics/summary', { token })).status, 403)
  assert.equal((await request('/api/reports/ER-1042/status', { token, method: 'PATCH', body: { status: 'Resolved' } })).status, 403)
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { ...citizen, role: 'admin' } })).status, 403)
  const report = await request('/api/reports', { token, method: 'POST', body: {
    type: 'Waste', description: 'Synthetic regression test report only', location: 'Fictional park',
    gmaps_url: 'https://www.google.com/maps?q=0,0', severity: 'Low',
  } })
  assert.equal(report.status, 201)
  assert.equal((await report.json()).report.user_id, user.id)
  assert.equal((await request('/uploads/private-file.png', { token })).status, 404)
})

test('explicitly provisioned demo admin can use demo-admin endpoints only', async () => {
  const response = await request('/api/auth/login', { method: 'POST', body: demoAdmin })
  assert.equal(response.status, 200)
  const { token } = await response.json()
  assert.equal((await request('/api/admin/users', { token })).status, 200)
  assert.equal((await request('/api/analytics/summary', { token })).status, 200)
  assert.equal((await request('/api/reports/ER-1042/status', { token, method: 'PATCH', body: { status: 'Resolved', note: 'Synthetic test' } })).status, 200)
  assert.equal((await request('/api/auth/me', { token: token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a') })).status, 401)
})

test('unavailable private database returns 503, never sample data, through the HTTP API', async () => {
  const { stdout } = await run(process.execPath, ['--input-type=module', '-e', `
    const { app, closePool } = await import('./backend/src/app.js')
    let server
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve) })
    const base = 'http://127.0.0.1:' + server.address().port
    const statuses = await Promise.all(['/api/health', '/api/reports', '/api/admin/users'].map(path => fetch(base + path).then(res => res.status)))
    console.log(JSON.stringify(statuses))
    await new Promise(resolve => server.close(resolve))
    await closePool()
  `], { env: { PATH: process.env.PATH, ...privateEnv }, timeout: 20000 })
  assert.deepEqual(JSON.parse(stdout.trim()), [503, 503, 503])
})

test('same-origin mutation and cookie CSRF protections; explicit browser security headers', async () => {
  const foreign = await fetch(base + '/api/auth/signup', { method: 'POST', headers: { Origin: 'https://not-ecoreport.example', 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(foreign.status, 403)
  const same = await fetch(base + '/api/auth/signup', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(same.status, 403)
  const normal = await fetch(base + '/api/auth/signup', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', 'X-Requested-With': 'EcoReport' }, body: '{}' })
  assert.equal(normal.status, 400)
  const health = await fetch(base + '/api/health')
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(health.headers.get('x-frame-options'), 'DENY')
  assert.match(health.headers.get('permissions-policy'), /geolocation=\(\)/)
})

test('uploads reject spoofed or oversized content; decode and re-encode valid photo', async () => {
  const sharp = (await import('sharp')).default
  const { token } = await (await request('/api/auth/signup', { method: 'POST', body: { name: 'Image Tester', email: 'images@example.invalid', password: randomBytes(16).toString('hex') } })).json()
  const upload = async (blob, filename) => {
    const body = new FormData()
    for (const [key, value] of Object.entries({ type: 'Waste', description: 'Synthetic image test report only', location: 'Fictional park', gmaps_url: 'https://www.google.com/maps?q=0,0', severity: 'Low' })) body.append(key, value)
    body.append('photo', blob, filename)
    return fetch(base + '/api/reports', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body })
  }
  assert.equal((await upload(new Blob(['not an image'], { type: 'image/png' }), 'bad.png')).status, 400)
  assert.equal((await upload(new Blob([Buffer.alloc(2 * 1024 * 1024 + 1)], { type: 'image/png' }), 'big.png')).status, 400)
  const jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: 'green' } }).jpeg().withExif({ IFD0: { Artist: 'Synthetic Test Metadata' } }).toBuffer()
  assert.equal((await upload(new Blob([jpg], { type: 'image/png' }), 'wrong.png')).status, 400)
  const response = await upload(new Blob([jpg], { type: 'image/jpeg' }), 'test.jpg')
  assert.equal(response.status, 201)
  const { report } = await response.json()
  assert.match(report.photo_url, /^data:image\/webp;base64,/)
  const out = await sharp(Buffer.from(report.photo_url.split(',')[1], 'base64')).metadata()
  assert.equal(out.format, 'webp')
  assert.equal(out.exif, undefined)
  assert.equal(out.xmp, undefined)
})

test('per-process rate limiter caps keys, limits attempts, and expires windows', async () => {
  const { boundedRateLimit } = await import('../backend/src/request-security.js')
  let time = 100
  const limit = boundedRateLimit({ limit: 2, windowMs: 1000, maxKeys: 2, now: () => time })
  const apply = ip => { let status = 200; const res = { setHeader() {}, status(n) { status = n; return this }, json() {} }; limit({ ip }, res, () => {}); return status }
  assert.equal(apply('a'), 200)
  assert.equal(apply('a'), 200)
  assert.equal(apply('a'), 429)
  assert.equal(apply('b'), 200)
  assert.equal(apply('c'), 429)
  time += 1000
  assert.equal(apply('c'), 200)
})

test('demo signup accepts fictional addresses only; unsafe link/date/coordinates rejected', async () => {
  const password = randomBytes(16).toString('hex')
  assert.equal((await request('/api/auth/signup', { method: 'POST', body: { name: 'Test', email: 'test@example.com', password } })).status, 400)
  const response = await request('/api/auth/signup', { method: 'POST', body: { name: 'Fictional Citizen', email: 'input@example.invalid', password } })
  assert.equal(response.status, 201)
  const { token } = await response.json()
  const valid = { type: 'Waste', description: 'Synthetic validation sample only.', location: 'Fictional park', gmaps_url: 'https://www.google.com/maps?q=0,0', latitude: 0, longitude: 0 }
  for (const invalid of [{ gmaps_url: 'https://www.google.com/url?q=bad' }, { gmaps_url: 'javascript:alert(1)' }, { date: '2026-02-30' }, { latitude: false }, { longitude: [] }]) {
    assert.equal((await request('/api/reports', { method: 'POST', token, body: { ...valid, ...invalid } })).status, 400)
  }
  const first = await (await request('/api/reports', { method: 'POST', token, body: valid })).json()
  const second = await (await request('/api/reports', { method: 'POST', token, body: valid })).json()
  assert.notEqual(first.report.id, second.report.id)
})

test('legacy standalone database initializer refuses demo before database actions', async () => {
  await assert.rejects(run(process.execPath, ['backend/src/init-db.js'], { env: { PATH: process.env.PATH, ECO_MODE: 'demo' }, timeout: 8000 }), error => error.code === 1 && error.stderr.includes('initialization refused'))
})

test('citizen report vote cookie cannot carry a different citizen identity', async () => {
  const signUp = async email => await (await request('/api/auth/signup', { method: 'POST', body: { name: 'Synthetic Cookie Tester', email, password: randomBytes(16).toString('hex') } })).json()
  const a = await signUp('vote-owner@example.invalid')
  const b = await signUp('vote-reader@example.invalid')
  const vote = await request('/api/reports/ER-1042/verify', { method: 'POST', token: a.token })
  assert.equal(vote.status, 200)
  const cookie = vote.headers.getSetCookie().find(v => v.startsWith('ecoreport.votes=')).split(';')[0]
  const result = await fetch(base + '/api/reports/ER-1042', { headers: { Authorization: 'Bearer ' + b.token, Cookie: cookie } })
  assert.equal(result.status, 200)
  assert.equal((await result.json()).report.verified_by_me, false)
})
