import { randomBytes, createHmac } from 'node:crypto'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const legacyEmails = new Set(['admin@ecoreport.in', 'citizen@ecoreport.in', 'mira.patel@ecoreport.in', 'dev.nair@ecoreport.in', 'sana.rao@ecoreport.in', 'kabir.mehta@ecoreport.in'])
const normalizeEmail = value => (value || '').trim().toLowerCase()

function privateCredential(env, prefix) {
  const email = normalizeEmail(env[prefix + '_EMAIL'])
  const password = env[prefix + '_PASSWORD'] || ''
  if (!email && !password) return null
  if (!emailPattern.test(email) || legacyEmails.has(email) || password.length < 16 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error(prefix + ' requires a new private email and a password of 16–72 UTF-8 bytes.')
  }
  return { email, password, name: (env[prefix + '_NAME'] || 'EcoReport Administrator').trim().slice(0, 100) }
}

export function loadSecurityConfig(env = process.env) {
  const hosted = env.NODE_ENV === 'production' || Boolean(env.VERCEL)
  const mode = env.ECO_MODE || (hosted ? '' : 'demo')
  if (mode !== 'demo' && mode !== 'private') throw new Error('Set ECO_MODE to demo or private explicitly on hosted deployments.')
  if (mode === 'demo' && env.DATABASE_URL) throw new Error('Demo mode must not have DATABASE_URL set.')
  if (mode === 'private' && !env.DATABASE_URL) throw new Error('Private mode requires DATABASE_URL; demo fallback is disabled.')
  let rootKey
  if (env.SESSION_SECRET) {
    if (!/^[a-f0-9]{64}$/i.test(env.SESSION_SECRET) || new Set(env.SESSION_SECRET.toLowerCase()).size < 8) {
      throw new Error('SESSION_SECRET must be a randomly generated 32-byte hex string.')
    }
    rootKey = Buffer.from(env.SESSION_SECRET, 'hex')
  } else {
    if (hosted || mode === 'private') throw new Error('Hosted or private mode requires SESSION_SECRET.')
    rootKey = randomBytes(32)
  }
  const admin = privateCredential(env, mode === 'demo' ? 'DEMO_ADMIN' : 'ADMIN')
  if (mode === 'private' && !admin) throw new Error('Private mode requires private ADMIN_EMAIL and ADMIN_PASSWORD.')
  const allowed = new Set((env.PRIVATE_USER_EMAILS || '').split(',').map(normalizeEmail).filter(Boolean))
  if ([...allowed].some(email => !emailPattern.test(email) || legacyEmails.has(email) || email === admin?.email)) {
    throw new Error('PRIVATE_USER_EMAILS must list approved non-admin, non-demo accounts.')
  }
  const derive = purpose => createHmac('sha256', rootKey).update('ecoreport:v2:' + mode + ':' + purpose).digest()
  return { mode, hosted, admin, databaseUrl: mode === 'private' ? env.DATABASE_URL : null,
    signingKey: derive('session'), vaultKey: derive('vault'),
    allows: (email, role) => mode === 'demo' || (role === 'admin' ? email === admin.email : role === 'user' && allowed.has(email)),
  }
}
