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
