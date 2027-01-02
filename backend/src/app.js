import 'dotenv/config'
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { lstat, readFile } from 'node:fs/promises'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import express from 'express'
import { boundedRateLimit, securityHeaders, sanitizePhoto, PhotoError } from './request-security.js'
import multer from 'multer'
import pg from 'pg'
import { loadSecurityConfig } from './security-config.js'

const { Pool } = pg
const isVercel = Boolean(process.env.VERCEL)
const isProduction = process.env.NODE_ENV === 'production' || isVercel
const SESSION_COOKIE = 'ecoreport.sid'
const VAULT_COOKIE = 'ecoreport.acct'
const REPS_COOKIE = 'ecoreport.reps'
const VOTES_COOKIE = 'ecoreport.votes'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7
const MAX_DEMO_REPORTS = 150
const MAX_DEMO_USERS = 500
const MAX_DEMO_UPDATES = 1000
const MAX_DEMO_VOTES = 250

const config = loadSecurityConfig()
const isDemo = config.mode === 'demo'
const sessionSecret = config.signingKey
const uploadDir = isVercel
  ? '/tmp/ecoreport-uploads'
  : fileURLToPath(new URL('../uploads/', import.meta.url))

// --- Signed stateless session & encrypted fallback account helpers ---
function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = createHmac('sha256', sessionSecret).update(data).digest('base64url')
  return `${data}.${sig}`
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null
  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const data = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expected = createHmac('sha256', sessionSecret).update(data).digest('base64url')
  const sigBuf = Buffer.from(sig)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
    if (!parsed || parsed.mode !== config.mode || typeof parsed.userId !== 'string' || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}

function encryptVault(accounts, purpose) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', config.vaultKey, iv)
  cipher.setAAD(Buffer.from(purpose, 'utf8'))
  const plaintext = Buffer.from(JSON.stringify(accounts.slice(0, 20)), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

function decryptVault(token, purpose) {
  if (!token || typeof token !== 'string' || token.length > 4096) return []
  const parts = token.split('.')
  if (parts.length !== 3) return []
  try {
    const iv = Buffer.from(parts[0], 'base64url')
    const tag = Buffer.from(parts[1], 'base64url')
    const encrypted = Buffer.from(parts[2], 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', config.vaultKey, iv)
    decipher.setAAD(Buffer.from(purpose, 'utf8'))
    decipher.setAuthTag(tag)
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
    const parsed = JSON.parse(decrypted)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function parseCookies(header) {
  const cookies = Object.create(null)
  if (!header || typeof header !== 'string') return cookies
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const key = part.slice(0, eq).trim()
    const val = part.slice(eq + 1).trim()
    try {
      cookies[key] = decodeURIComponent(val)
    } catch {
      cookies[key] = val
    }
  }
  return cookies
}

function cookieOptions(req, maxAgeMs) {
  const isHttps = isVercel || isProduction || req.secure
  const sameSite = process.env.SESSION_SAME_SITE === 'none' && isHttps ? 'none' : 'lax'
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite,
    ...(isHttps && sameSite === 'none' ? { partitioned: true } : {}),
    path: '/',
    ...(typeof maxAgeMs === 'number' ? { maxAge: maxAgeMs } : {}),
  }
}

// --- Database connection & lazy schema bootstrap ---
let pool = null
let dbMode = isDemo ? 'mock' : 'unavailable'
let dbInitPromise = null

const SCHEMA_SQL = `
DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pgcrypto; EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE report_severity AS ENUM ('Low', 'Medium', 'High'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE report_status AS ENUM ('Pending', 'In Progress', 'Resolved'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SEQUENCE IF NOT EXISTS report_number_seq START WITH 1043;
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT NOT NULL UNIQUE DEFAULT ('ER-' || nextval('report_number_seq')::TEXT),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  type VARCHAR(30) NOT NULL CHECK (type IN ('Waste', 'Water', 'Air', 'Noise', 'Trees', 'Drainage', 'Other')),
  description VARCHAR(1000) NOT NULL,
  location VARCHAR(180) NOT NULL,
  gmaps_url TEXT,
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  severity report_severity NOT NULL DEFAULT 'Medium',
  status report_status NOT NULL DEFAULT 'Pending',
  photo_url TEXT,
  resolution_photo_url TEXT,
  observed_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((latitude IS NULL) = (longitude IS NULL))
);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS gmaps_url TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution_photo_url TEXT;
CREATE TABLE IF NOT EXISTS report_verifications (
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (report_id, user_id)
);
CREATE TABLE IF NOT EXISTS report_status_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  old_status report_status,
  new_status report_status NOT NULL,
  note VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_status_created_idx ON reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_type_created_idx ON reports(type, created_at DESC);
CREATE INDEX IF NOT EXISTS report_updates_report_created_idx ON report_status_updates(report_id, created_at);
`

class DatabaseUnavailable extends Error {}

async function initDb() {
  if (isDemo) return false
  let candidatePool
  try {
    candidatePool = new Pool({
      connectionString: config.databaseUrl,
      max: isVercel ? 5 : 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
    })
    candidatePool.on('error', () => {
      console.error('EcoReport database connection error.')
    })
    await candidatePool.query('SELECT 1')
    await candidatePool.query(SCHEMA_SQL)
    const adminHash = await bcrypt.hash(config.admin.password, 12)
    await candidatePool.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [config.admin.name, config.admin.email, adminHash],
    )
    const { rows } = await candidatePool.query('SELECT role, password_hash FROM users WHERE email = $1', [config.admin.email])
    if (rows[0]?.role !== 'admin' || !(await bcrypt.compare(config.admin.password, rows[0].password_hash))) {
      throw new Error('Existing administrator account needs operator review.')
    }
    pool = candidatePool
    dbMode = 'postgresql'
    return true
  } catch {
    if (candidatePool) await candidatePool.end().catch(() => {})
    console.error('EcoReport private database or administrator configuration unavailable.')
    throw new DatabaseUnavailable('Private storage is unavailable.')
  }
}

async function ensureDbReady() {
  if (isDemo) return false
  if (!dbInitPromise) dbInitPromise = initDb().catch(error => {
    dbInitPromise = null
    throw error
  })
  await dbInitPromise
  return dbMode === 'postgresql' && pool !== null
}

// --- In-memory fallback store ---
const mockUsers = []
const mockReports = [
  {
    id: 'mock-rep-1042',
    report_code: 'ER-1042',
    user_id: 'mock-user-1',
    type: 'Waste',
    description: 'Overflowing bins near the park entrance need attention.',
    location: 'Carter Road, Bandra West',
    gmaps_url: 'https://www.google.com/maps?q=19.0596,72.8295',
    latitude: 19.0596,
    longitude: 72.8295,
    severity: 'High',
    status: 'In Progress',
    photo_url: '/issues/waste-dumping.png',
    resolution_photo_url: null,
    observed_on: '2026-10-18',
    created_at: '2026-10-18T09:30:00Z',
    updated_at: '2026-10-19T08:00:00Z',
    submitter: 'Aarav S.',
    verifications: ['mock-user-2', 'mock-user-3', 'mock-user-4'],
  },
  {
    id: 'mock-rep-1041',
    report_code: 'ER-1041',
    user_id: 'mock-user-2',
    type: 'Water',
    description: 'A leaking public tap is leaving water pooled on the footpath.',
    location: 'Lake Road, Powai',
    gmaps_url: 'https://www.google.com/maps?q=19.1176,72.9060',
    latitude: 19.1176,
    longitude: 72.9060,
    severity: 'Medium',
    status: 'Pending',
    photo_url: '/issues/water-pollution.png',
    resolution_photo_url: null,
    observed_on: '2026-10-17',
    created_at: '2026-10-17T12:10:00Z',
    updated_at: '2026-10-17T12:10:00Z',
    submitter: 'Mira P.',
    verifications: ['mock-user-1', 'mock-user-5'],
  },
  {
    id: 'mock-rep-1040',
    report_code: 'ER-1040',
    user_id: 'mock-user-3',
    type: 'Trees',
    description: 'Several young trees were damaged beside the road and needed protective guards and replanting.',
    location: 'Hiranandani Gardens, Powai',
    gmaps_url: 'https://www.google.com/maps?q=19.1197,72.9050',
    latitude: 19.1197,
    longitude: 72.9050,
    severity: 'Low',
    status: 'Resolved',
    photo_url: '/issues/tree-felling.png',
    resolution_photo_url: '/issues/restored-canopy.jpg',
    observed_on: '2026-10-16',
    created_at: '2026-10-16T07:20:00Z',
    updated_at: '2026-10-18T15:00:00Z',
    submitter: 'Dev N.',
    verifications: ['mock-user-1', 'mock-user-2', 'mock-user-4', 'mock-user-5'],
  },
  {
    id: 'mock-rep-1039',
    report_code: 'ER-1039',
    user_id: 'mock-user-4',
    type: 'Air',
    description: 'Heavy smoke and dust are affecting nearby homes in the evening.',
    location: 'Andheri East',
    gmaps_url: 'https://www.google.com/maps?q=19.1136,72.8697',
    latitude: 19.1136,
    longitude: 72.8697,
    severity: 'High',
    status: 'In Progress',
    photo_url: '/issues/air-pollution.png',
    resolution_photo_url: null,
    observed_on: '2026-10-15',
    created_at: '2026-10-15T15:40:00Z',
    updated_at: '2026-10-16T09:00:00Z',
    submitter: 'Sana R.',
    verifications: ['mock-user-1'],
  },
  {
    id: 'mock-rep-1038',
    report_code: 'ER-1038',
    user_id: 'mock-user-5',
    type: 'Noise',
    description: 'Repeated late-night construction noise is disturbing residents.',
    location: 'Vashi, Navi Mumbai',
    gmaps_url: 'https://www.google.com/maps?q=19.0771,72.9980',
    latitude: 19.0771,
    longitude: 72.9980,
    severity: 'Medium',
    status: 'Pending',
    photo_url: null,
    resolution_photo_url: null,
    observed_on: '2026-10-14',
    created_at: '2026-10-14T18:15:00Z',
    updated_at: '2026-10-14T18:15:00Z',
    submitter: 'Kabir M.',
    verifications: [],
  },
]
const mockUpdates = [
  { id: 'up1', report_code: 'ER-1042', changed_by: 'Field Desk', old_status: null, new_status: 'Pending', note: 'Report received and shared with the local team.', created_at: '2026-10-18T09:30:00Z' },
  { id: 'up2', report_code: 'ER-1042', changed_by: 'Sanitation Unit', old_status: 'Pending', new_status: 'In Progress', note: 'Cleanup has been scheduled.', created_at: '2026-10-19T08:00:00Z' },
  { id: 'up3', report_code: 'ER-1040', changed_by: 'Field Desk', old_status: null, new_status: 'Pending', note: 'Logged for urban forestry inspection.', created_at: '2026-10-16T07:20:00Z' },
  { id: 'up4', report_code: 'ER-1040', changed_by: 'EcoReport Admin', old_status: 'Pending', new_status: 'Resolved', note: 'Saplings stabilized, protective tree guards installed, and after-care photo attached.', created_at: '2026-10-18T15:00:00Z' },
]

let mockSeedPromise = null
async function seedEnvMockUsers() {
  if (mockSeedPromise) return mockSeedPromise
  mockSeedPromise = (async () => {
    const seededCommunity = [
      ...(config.admin ? [{
        id: 'env-admin-1',
        name: config.admin.name,
        email: config.admin.email,
        password_hash: await bcrypt.hash(config.admin.password, 12),
        role: 'admin',
        created_at: '2026-10-01T08:00:00Z',
      }] : []),
      {
        id: 'mock-user-1',
        name: 'Demo Citizen',
        email: 'sample-citizen@example.invalid',
        password_hash: '',
        role: 'user',
        created_at: '2026-10-05T09:15:00Z',
      },
      {
        id: 'mock-user-2',
        name: 'Mira Patel',
        email: 'mira.patel@ecoreport.in',
        password_hash: '',
        role: 'user',
        created_at: '2026-10-09T11:20:00Z',
      },
      {
        id: 'mock-user-3',
        name: 'Dev Nair',
        email: 'dev.nair@ecoreport.in',
        password_hash: '',
        role: 'user',
        created_at: '2026-10-11T14:40:00Z',
      },
      {
        id: 'mock-user-4',
        name: 'Sana Rao',
        email: 'sana.rao@ecoreport.in',
        password_hash: '',
        role: 'user',
        created_at: '2026-10-12T16:10:00Z',
      },
      {
        id: 'mock-user-5',
        name: 'Kabir Mehta',
        email: 'kabir.mehta@ecoreport.in',
        password_hash: '',
        role: 'user',
        created_at: '2026-10-13T10:05:00Z',
      },
    ]
    for (const account of seededCommunity) {
      if (!mockUsers.some(u => u.email === account.email)) {
        mockUsers.push(account)
      }
    }
  })()
  return mockSeedPromise
}

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', isVercel || process.env.TRUST_PROXY === '1' ? 1 : false)
app.use(securityHeaders({ demo: isDemo, production: isProduction }))

function isSameOriginRequest(origin, req) {
  if (!origin) return false
  try {
    const parsed = new URL(origin)
    const scheme = isVercel || isProduction ? 'https' : req.protocol
    if (parsed.origin === new URL(scheme + '://' + req.headers.host).origin) return true
    if (process.env.FRONTEND_ORIGIN && parsed.origin === new URL(process.env.FRONTEND_ORIGIN).origin) return true
    if (!isProduction && ['localhost', '127.0.0.1'].includes(parsed.hostname) && ['localhost', '127.0.0.1'].includes(req.hostname) && parsed.protocol === 'http:') return true
    return false
  } catch {
    return false
  }
}

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (!origin) return next()
  if (isSameOriginRequest(origin, req)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With')
    if (req.method === 'OPTIONS') return res.status(204).end()
    return next()
  }
  return res.status(403).json({ message: 'Cross-origin request blocked.' })
})

// Reject abusive traffic before parsing bodies, hashing passwords, or connecting to private storage.
const authLimiter = boundedRateLimit({ limit: 30, windowMs: 15 * 60 * 1000 })
const mutationLimiter = boundedRateLimit({ limit: 60, windowMs: 5 * 60 * 1000 })
const apiLimiter = boundedRateLimit({ limit: 300, windowMs: 5 * 60 * 1000 })
app.use('/api', apiLimiter)
app.use(['/api/auth/signup', '/api/auth/login'], (req, res, next) => req.method === 'POST' ? authLimiter(req, res, next) : next())
app.use('/api', (req, res, next) => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? mutationLimiter(req, res, next) : next())
app.use(express.json({ limit: '64kb' }))

// Parse session cookie or Bearer token on every request (stateless HMAC-signed token survives cold starts)
app.use((req, _res, next) => {
  const cookies = parseCookies(req.headers.cookie)
  req.cookies = cookies
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  const cookieSession = verifyToken(cookies[SESSION_COOKIE])
  const bearerSession = verifyToken(bearerToken)
  req.authSession = cookieSession || bearerSession
  req.usedBearerAuth = Boolean(!cookieSession && bearerSession)
  next()
})

// All private requests use the database; never silently switch to a demo store.
app.use(['/api', '/uploads'], async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  if (isDemo) {
    await seedEnvMockUsers()
    const session = req.authSession
    if (session?.role === 'admin') {
      const account = mockUsers.find(u => u.id === session.userId && u.email === session.email && u.role === 'admin')
      if (!account) req.authSession = null
    }
    return next()
  }
  await ensureDbReady()
  if (req.authSession) {
    const { rows } = await pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = $1', [req.authSession.userId])
    const account = rows[0]
    req.authSession = account && config.allows(account.email, account.role)
      ? { ...req.authSession, userId: account.id, name: account.name, email: account.email, role: account.role, created_at: account.created_at }
      : null
  }
  // The only anonymous private API routes are authentication and health.
  const path = req.originalUrl.split('?')[0]
  if (!req.authSession && !['/api/health', '/api/auth/login', '/api/auth/signup', '/api/auth/logout', '/api/auth/me'].includes(path)) {
    return res.status(401).json({ message: 'Sign in to continue.' })
  }
  next()
})

// Preserve prior private upload references, never serve the private directory in demo mode.
app.get('/uploads/:filename', async (req, res) => {
  if (isDemo) return res.status(404).end()
  if (!req.authSession) return res.status(401).end()
  const name = req.params.filename
  if (!/^[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(name)) return res.status(404).end()
  const reference = '/uploads/' + name
  const { rows } = await pool.query('SELECT 1 FROM reports WHERE photo_url = $1 OR resolution_photo_url = $1 LIMIT 1', [reference])
  if (!rows.length) return res.status(404).end()
  try {
    const filename = path.join(uploadDir, name)
    const stat = await lstat(filename)
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return res.status(404).end()
    const ext = path.extname(name).toLowerCase()
    const mimetype = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
    const data = await sanitizePhoto({ buffer: await readFile(filename), mimetype })
    return res.type('image/webp').send(Buffer.from(data.split(',')[1], 'base64'))
  } catch { return res.status(404).end() }
})
app.use('/uploads', (_req, res) => res.status(404).end())

// CSRF protection for cookie-authenticated mutations
app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next()
  const origin = req.headers.origin
  const customHeader = req.headers['x-requested-with']
  if (origin && !isSameOriginRequest(origin, req)) {
    return res.status(403).json({ message: 'Cross-origin request blocked.' })
  }
  if (!req.usedBearerAuth && customHeader !== 'EcoReport' && (req.cookies?.[SESSION_COOKIE] || origin)) {
    return res.status(403).json({ message: 'Missing request verification header.' })
  }
  next()
})

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 10, fieldSize: 4096, parts: 11 },
  fileFilter: (_req, file, callback) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
    ? callback(null, true)
    : callback(new Error('File type not allowed')),
})

const publicUser = row => ({ id: row.id, name: row.name, email: row.email, role: row.role, created_at: row.created_at })
const validEmail = email => typeof email === 'string' && email.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
const validReportTypes = new Set(['Waste', 'Water', 'Air', 'Noise', 'Trees', 'Drainage', 'Other'])
const validSeverities = new Set(['Low', 'Medium', 'High'])
const validStatuses = new Set(['Pending', 'In Progress', 'Resolved'])

function isGoogleMapsUrl(value) {
  try {
    if (typeof value !== 'string' || value.length > 2048) return false
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && (((url.hostname === 'google.com' || url.hostname === 'www.google.com') && /^\/maps(?:\/|$)/.test(url.pathname)) || url.hostname === 'maps.google.com' || url.hostname === 'maps.app.goo.gl' || (url.hostname === 'goo.gl' && /^\/maps(?:\/|$)/.test(url.pathname)))
  } catch { return false }
}

function getCookieReports(req) {
  return req.authSession ? decryptVault(req.cookies?.[REPS_COOKIE], 'reports:' + req.authSession.userId).filter(r => r && r.report_code && r.user_id === req.authSession.userId) : []
}

function saveCookieReport(req, res, row) {
  if (row.user_id !== req.authSession?.userId) return
  const compact = {
    ...row,
    photo_url: row.photo_url && row.photo_url.startsWith('data:') ? null : row.photo_url,
    resolution_photo_url: row.resolution_photo_url && row.resolution_photo_url.startsWith('data:') ? null : row.resolution_photo_url,
  }
  const existing = getCookieReports(req).filter(r => r.report_code !== row.report_code)
  existing.unshift(compact)
  if (Array.isArray(compact.verifications)) compact.verifications = compact.verifications.slice(0, 10)
  const limited = existing.slice(0, 3)
  while (limited.length && Buffer.byteLength(JSON.stringify(limited)) > 2400) limited.pop()
  res.cookie(REPS_COOKIE, encryptVault(limited, 'reports:' + req.authSession.userId), cookieOptions(req, 1000 * 60 * 60 * 24 * 14))
}

function getCookieVotePairs(req) {
  return req.authSession ? decryptVault(req.cookies?.[VOTES_COOKIE], 'votes:' + req.authSession.userId).filter(v => Array.isArray(v) && typeof v[0] === 'string') : []
}

function saveCookieVote(req, res, reportCode, verified) {
  const existing = getCookieVotePairs(req).filter(v => v[0] !== reportCode)
  existing.unshift([reportCode, verified ? 1 : 0])
  res.cookie(VOTES_COOKIE, encryptVault(existing.slice(0, 20), 'votes:' + req.authSession.userId), cookieOptions(req, 1000 * 60 * 60 * 24 * 30))
}

function mergedMockReports(req) {
  const fromCookie = getCookieReports(req)
  const byCode = new Map(mockReports.map(r => [r.report_code, r]))
  for (const r of fromCookie) {
    const mem = byCode.get(r.report_code)
    if (!mem) byCode.set(r.report_code, r)
    else if (new Date(r.updated_at).getTime() > new Date(mem.updated_at).getTime()) {
      byCode.set(r.report_code, {
        ...mem,
        ...r,
        photo_url: mem.photo_url || r.photo_url,
        resolution_photo_url: mem.resolution_photo_url || r.resolution_photo_url,
        verifications: Array.isArray(r.verifications) ? r.verifications : mem.verifications,
      })
    }
  }
  return Array.from(byCode.values())
}

function mockRowWithVotes(row, req) {
  const userId = req.authSession?.userId || null
  const votes = new Set(Array.isArray(row.verifications) ? row.verifications : [])
  const cookieVote = getCookieVotePairs(req).find(v => v[0] === row.report_code)
  if (userId && cookieVote) {
    if (cookieVote[1] === 1) votes.add(userId)
    else votes.delete(userId)
  }
  return {
    ...row,
    verifications_count: votes.size,
    verified_by_me: userId ? votes.has(userId) : false,
  }
}

function setSessionCookie(req, res, user) {
  const token = signToken({
    mode: config.mode,
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    created_at: user.created_at,
    exp: Date.now() + SESSION_TTL_MS,
  })
  res.cookie(SESSION_COOKIE, token, cookieOptions(req, SESSION_TTL_MS))
  return token
}

function saveVaultAccount(req, res, userRow) {
  if (!isDemo || userRow.role !== 'user') return
  const existing = decryptVault(req.cookies?.[VAULT_COOKIE], 'accounts').filter(u => u.email !== userRow.email)
  existing.unshift({
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    password_hash: userRow.password_hash,
    role: userRow.role,
    created_at: userRow.created_at,
  })
  res.cookie(VAULT_COOKIE, encryptVault(existing.slice(0, 5), 'accounts'), cookieOptions(req, 1000 * 60 * 60 * 24 * 30))
}

function requireUser(req, res, next) {
  if (!req.authSession?.userId) return res.status(401).json({ message: 'Sign in to continue.' })
  next()
}
async function requireAdmin(req, res, next) {
  if (!req.authSession?.userId || req.authSession?.role !== 'admin') {
    return res.status(403).json({ message: 'Administrator permission is required.' })
  }
  const hasPg = await ensureDbReady()
  if (hasPg) {
    try {
      const { rows } = await pool.query('SELECT role FROM users WHERE id = $1', [req.authSession.userId])
      if (!rows[0] || rows[0].role !== 'admin') {
        return res.status(403).json({ message: 'Administrator permission is required.' })
      }
    } catch {
      return res.status(500).json({ message: 'Could not verify administrator permission.' })
    }
  } else {
    const known = mockUsers.find(u => u.id === req.authSession.userId || u.email === req.authSession.email)
    if (!known || known.role !== 'admin' || known.email !== config.admin?.email) {
      return res.status(403).json({ message: 'Administrator permission is required.' })
    }
  }
  next()
}
function parseNullableNumber(value) {
  if (value === undefined || value === null || value === '') return null
  if ((typeof value !== 'string' && typeof value !== 'number') || (typeof value === 'string' && !value.trim())) return NaN
  const n = Number(value)
  return Number.isFinite(n) ? n : NaN
}
function reportFromRow(row, viewer = null) {
  const isAdmin = viewer?.role === 'admin'
  const isOwner = Boolean(viewer?.userId && viewer.userId === row.user_id)
  return {
    id: row.report_code,
    user_id: isAdmin || isOwner ? row.user_id : 'community',
    type: row.type, description: row.description,
    location: row.location, gmaps_url: row.gmaps_url, latitude: row.latitude, longitude: row.longitude, severity: row.severity,
    status: row.status, photo_url: row.photo_url, resolution_photo_url: row.resolution_photo_url || null,
    verifications_count: Number(row.verifications_count || 0),
    verified_by_me: Boolean(row.verified_by_me),
    created_at: row.created_at, updated_at: row.updated_at,
    submitter: row.submitter,
  }
}
function buildReportSelect(viewerUserId) {
  return {
    sql: `SELECT r.id, r.report_code, r.user_id, r.type, r.description, r.location, r.latitude, r.longitude,
      r.gmaps_url, r.severity, r.status, r.photo_url, r.resolution_photo_url, r.observed_on, r.created_at, r.updated_at, u.name AS submitter,
      (SELECT COUNT(*)::int FROM report_verifications rv WHERE rv.report_id = r.id) AS verifications_count,
      ${viewerUserId ? 'EXISTS(SELECT 1 FROM report_verifications rv WHERE rv.report_id = r.id AND rv.user_id = $1)' : 'FALSE'} AS verified_by_me
      FROM reports r JOIN users u ON u.id = r.user_id`,
    baseParams: viewerUserId ? [viewerUserId] : [],
  }
}

app.get('/api/health', async (_req, res) => {
  const hasPg = await ensureDbReady()
  if (!hasPg) return res.json({ status: 'ok', mode: 'demo', database: 'mock' })
  await pool.query('SELECT 1')
  res.json({ status: 'ok', mode: 'private', database: 'connected' })
})

app.post('/api/auth/signup', async (req, res) => {
  if (!isDemo) return res.status(403).json({ message: 'Private accounts are provisioned by the administrator.' })
  const { name, email, password } = req.body || {}
  const cleanName = typeof name === 'string' ? name.trim() : ''
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (cleanName.length < 2 || cleanName.length > 100 || !validEmail(cleanEmail) || !cleanEmail.endsWith('.invalid') || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ message: 'For the public demo, use a fictional name, an example.invalid email, and a password between 8 and 72 UTF-8 bytes.' })
  }
  const hasPg = await ensureDbReady()
  const passwordHash = await bcrypt.hash(password, 10)

  if (!hasPg) {
    if (mockUsers.length >= MAX_DEMO_USERS) return res.status(503).json({ message: 'Demo capacity reached. Please try again later.' })
    const vaultUsers = decryptVault(req.cookies?.[VAULT_COOKIE], 'accounts')
    if (mockUsers.some(u => u.email === cleanEmail) || vaultUsers.some(u => u.email === cleanEmail)) {
      return res.status(409).json({ message: 'An account with this email already exists.' })
    }
    const newUser = {
      id: randomUUID(),
      name: cleanName,
      email: cleanEmail,
      password_hash: passwordHash,
      role: 'user',
      created_at: new Date().toISOString(),
    }
    mockUsers.push(newUser)
    saveVaultAccount(req, res, newUser)
    const token = setSessionCookie(req, res, newUser)
    return res.status(201).json({ user: publicUser(newUser), token })
  }

  return res.status(503).json({ message: 'Account registration unavailable.' })
})

app.post('/api/auth/login', async (req, res) => {
  const { email, password, role = 'user' } = req.body || {}
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!validEmail(cleanEmail) || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72 || !['user', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Enter a valid email, password, and account type.' })
  }
  const hasPg = await ensureDbReady()
  let userRow

  if (!hasPg) {
    await seedEnvMockUsers()
    userRow = mockUsers.find(u => u.email === cleanEmail && u.password_hash)
    if (!userRow) {
      const vaultUser = decryptVault(req.cookies?.[VAULT_COOKIE], 'accounts').find(u => u.email === cleanEmail && u.password_hash && u.role === 'user' && u.email !== config.admin?.email)
      if (vaultUser) {
        const idx = mockUsers.findIndex(u => u.email === cleanEmail)
        if (idx >= 0) mockUsers[idx] = vaultUser
        else if (mockUsers.length < MAX_DEMO_USERS) mockUsers.push(vaultUser)
        userRow = vaultUser
      }
    }
  } else {
    const { rows } = await pool.query('SELECT id, name, email, role, created_at, password_hash FROM users WHERE email = $1', [cleanEmail])
    userRow = rows[0]
  }

  if (!userRow || (!isDemo && (password.length < 16 || !config.allows(userRow.email, userRow.role))) || !(await bcrypt.compare(password, userRow.password_hash))) {
    return res.status(401).json({ message: 'Email or password is incorrect.' })
  }
  if (userRow.role !== role) {
    return res.status(403).json({ message: role === 'admin' ? 'This account does not have administrator access.' : 'Use the administrator login for this account.' })
  }

  if (!hasPg) saveVaultAccount(req, res, userRow)
  const token = setSessionCookie(req, res, userRow)
  res.json({ user: publicUser(userRow), token })
})

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req))
  res.status(204).end()
})

app.get('/api/auth/me', async (req, res) => {
  if (!req.authSession?.userId) return res.status(401).json({ message: 'You are not signed in.' })
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    const user = {
      id: req.authSession.userId,
      name: req.authSession.name,
      email: req.authSession.email,
      role: req.authSession.role,
      created_at: req.authSession.created_at,
    }
    if (!mockUsers.some(u => u.id === user.id)) {
      const vaultUser = decryptVault(req.cookies?.[VAULT_COOKIE], 'accounts').find(u => u.email === user.email && u.password_hash && u.role === 'user' && u.id === user.id)
      if (mockUsers.length < MAX_DEMO_USERS) mockUsers.push(vaultUser || { ...user, password_hash: '' })
    }
    return res.json({ user: publicUser(user) })
  }
  const { rows } = await pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = $1', [req.authSession.userId])
  if (!rows[0]) return res.status(401).json({ message: 'Your session has expired. Sign in again.' })
  res.json({ user: publicUser(rows[0]) })
})

app.get('/api/reports', async (req, res) => {
  const viewerId = req.authSession?.userId || null
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    const all = mergedMockReports(req)
    return res.json({
      reports: [...all]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .map(row => reportFromRow(mockRowWithVotes(row, req), req.authSession)),
    })
  }
  const { sql, baseParams } = buildReportSelect(viewerId)
  const { rows } = await pool.query(`${sql} ORDER BY r.created_at DESC`, baseParams)
  res.json({ reports: rows.map(row => reportFromRow(row, req.authSession)) })
})

app.get('/api/reports/:id', async (req, res) => {
  const viewerId = req.authSession?.userId || null
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    const row = mergedMockReports(req).find(r => r.report_code === req.params.id)
    if (!row) return res.status(404).json({ message: 'Report not found.' })
    const report = reportFromRow(mockRowWithVotes(row, req), req.authSession)
    report.updates = mockUpdates
      .filter(u => u.report_code === req.params.id)
      .map(u => ({ id: u.id, report_id: u.report_code, changed_by: u.changed_by, old_status: u.old_status, new_status: u.new_status, note: u.note, created_at: u.created_at }))
    return res.json({ report })
  }
  const { sql, baseParams } = buildReportSelect(viewerId)
  const codeParamIdx = baseParams.length + 1
  const { rows } = await pool.query(`${sql} WHERE r.report_code = $${codeParamIdx}`, [...baseParams, req.params.id])
  if (!rows[0]) return res.status(404).json({ message: 'Report not found.' })
  const report = reportFromRow(rows[0], req.authSession)
  const history = await pool.query(`SELECT s.id, r.report_code AS report_id, COALESCE(u.name, 'Field Team') AS changed_by,
    s.old_status, s.new_status, s.note, s.created_at FROM report_status_updates s
    JOIN reports r ON r.id = s.report_id LEFT JOIN users u ON u.id = s.changed_by
    WHERE r.report_code = $1 ORDER BY s.created_at ASC`, [req.params.id])
  report.updates = history.rows
  res.json({ report })
})

app.post('/api/reports/:id/verify', requireUser, async (req, res) => {
  const userId = req.authSession.userId
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    let row = mockReports.find(r => r.report_code === req.params.id)
    if (!row) {
      row = getCookieReports(req).find(r => r.report_code === req.params.id)
      if (row && mockReports.length < MAX_DEMO_REPORTS) mockReports.unshift(row)
    }
    if (!row) return res.status(404).json({ message: 'Report not found.' })
    const current = mockRowWithVotes(row, req)
    const nextVerified = !current.verified_by_me
    const votes = new Set(Array.isArray(row.verifications) ? row.verifications : [])
    if (nextVerified && votes.size >= MAX_DEMO_VOTES) return res.status(503).json({ message: 'Demo verification capacity reached.' })
    if (nextVerified) votes.add(userId)
    else votes.delete(userId)
    row.verifications = Array.from(votes)
    saveCookieVote(req, res, row.report_code, nextVerified)
    return res.json({ report_id: row.report_code, verifications_count: votes.size, verified_by_me: nextVerified })
  }

  const target = await pool.query('SELECT id, report_code FROM reports WHERE report_code = $1', [req.params.id])
  if (!target.rows[0]) return res.status(404).json({ message: 'Report not found.' })
  const reportDbId = target.rows[0].id
  const existing = await pool.query('SELECT 1 FROM report_verifications WHERE report_id = $1 AND user_id = $2', [reportDbId, userId])
  let verifiedByMe = false
  if (existing.rows[0]) {
    await pool.query('DELETE FROM report_verifications WHERE report_id = $1 AND user_id = $2', [reportDbId, userId])
    verifiedByMe = false
  } else {
    await pool.query('INSERT INTO report_verifications (report_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [reportDbId, userId])
    verifiedByMe = true
  }
  const countRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM report_verifications WHERE report_id = $1', [reportDbId])
  res.json({ report_id: target.rows[0].report_code, verifications_count: countRes.rows[0].cnt, verified_by_me: verifiedByMe })
})

app.get('/api/admin/users', requireUser, requireAdmin, async (req, res) => {
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    await seedEnvMockUsers()
    const allReports = mergedMockReports(req)
    const users = mockUsers.map(u => ({
      ...publicUser(u),
      report_count: allReports.filter(r => r.user_id === u.id).length,
    }))
    return res.json({ users })
  }
  const { rows } = await pool.query(`SELECT u.id, u.name, u.email, u.role, u.created_at,
    COUNT(r.id)::int AS report_count FROM users u LEFT JOIN reports r ON r.user_id = u.id
    GROUP BY u.id ORDER BY u.created_at DESC`)
  res.json({ users: rows })
})

app.post('/api/reports', requireUser, photoUpload.single('photo'), async (req, res) => {
  const { type, description, location, gmaps_url: gmapsUrl, severity = 'Medium', date } = req.body || {}
  const latitude = parseNullableNumber(req.body?.latitude)
  const longitude = parseNullableNumber(req.body?.longitude)
  if (req.body?.date !== undefined && req.body.date !== '' && (typeof req.body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(req.body.date) || !Number.isFinite(Date.parse(req.body.date)) || new Date(req.body.date).toISOString().slice(0, 10) !== req.body.date)) return res.status(400).json({ message: 'Enter a valid observation date.' })
  if (!validReportTypes.has(type) || typeof description !== 'string' || description.trim().length < 12 || description.length > 1000 || typeof location !== 'string' || !location.trim() || location.trim().length > 180 || !isGoogleMapsUrl(gmapsUrl) || !validSeverities.has(severity)) {
    return res.status(400).json({ message: 'Choose an issue type, describe it, and provide a valid Google Maps link.' })
  }
  if (Number.isNaN(latitude) || Number.isNaN(longitude) || ((latitude === null) !== (longitude === null)) || (latitude !== null && (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180))) {
    return res.status(400).json({ message: 'Provide both valid latitude and longitude values, or leave both blank.' })
  }
  const observedOn = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10)
  let photoUrl = null
  if (req.file) photoUrl = await sanitizePhoto(req.file)

  const hasPg = await ensureDbReady()
  if (!hasPg) {
    if (mockReports.length >= MAX_DEMO_REPORTS || mockUpdates.length >= MAX_DEMO_UPDATES) return res.status(503).json({ message: 'Demo capacity reached. Please try again later.' })
    const submitter = req.authSession.name || mockUsers.find(u => u.id === req.authSession.userId)?.name || 'Community member'
    const now = new Date().toISOString()
    const reportCode = 'ER-' + randomUUID().slice(0, 13)
    const row = {
      id: randomUUID(),
      report_code: reportCode,
      user_id: req.authSession.userId,
      type,
      description: description.trim(),
      location: location.trim(),
      gmaps_url: gmapsUrl.trim(),
      latitude,
      longitude,
      severity,
      status: 'Pending',
      photo_url: photoUrl,
      resolution_photo_url: null,
      observed_on: observedOn,
      created_at: now,
      updated_at: now,
      submitter,
      verifications: [req.authSession.userId],
    }
    mockReports.unshift(row)
    saveCookieReport(req, res, row)
    saveCookieVote(req, res, reportCode, true)
    mockUpdates.push({
      id: randomUUID(),
      report_code: reportCode,
      changed_by: submitter,
      old_status: null,
      new_status: 'Pending',
      note: 'Report received by the EcoReport registry.',
      created_at: now,
    })
    return res.status(201).json({ report: reportFromRow(mockRowWithVotes(row, req), req.authSession) })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(`INSERT INTO reports (user_id, type, description, location, gmaps_url, latitude, longitude, severity, photo_url, observed_on)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`, [req.authSession.userId, type, description.trim(), location.trim(), gmapsUrl.trim(), latitude, longitude, severity, photoUrl, observedOn])
    const reportDbId = rows[0].id
    await client.query('INSERT INTO report_verifications (report_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [reportDbId, req.authSession.userId])
    await client.query('INSERT INTO report_status_updates (report_id, changed_by, old_status, new_status, note) VALUES ($1, $2, NULL, $3, $4)', [reportDbId, req.authSession.userId, 'Pending', 'Report received by the EcoReport registry.'])
    const { sql, baseParams } = buildReportSelect(req.authSession.userId)
    const report = await client.query(`${sql} WHERE r.id = $2`, [...baseParams, reportDbId])
    await client.query('COMMIT')
    res.status(201).json({ report: reportFromRow(report.rows[0], req.authSession) })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
})

app.patch('/api/reports/:id/status', requireUser, requireAdmin, photoUpload.single('resolution_photo'), async (req, res) => {
  const { status, note = '' } = req.body || {}
  if (!validStatuses.has(status) || typeof note !== 'string' || note.length > 500) {
    return res.status(400).json({ message: 'Choose a valid status and a note under 500 characters.' })
  }
  const trimmedNote = note.trim()
  let resolutionPhotoUrl = null
  if (req.file) resolutionPhotoUrl = await sanitizePhoto(req.file)
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    let row = mockReports.find(r => r.report_code === req.params.id)
    if (!row) {
      row = getCookieReports(req).find(r => r.report_code === req.params.id)
      if (row && mockReports.length < MAX_DEMO_REPORTS) mockReports.unshift(row)
    }
    if (!row) return res.status(404).json({ message: 'Report not found.' })
    if (row.status !== status || trimmedNote || resolutionPhotoUrl) {
      if (mockUpdates.length >= MAX_DEMO_UPDATES) return res.status(503).json({ message: 'Demo capacity reached. Please try again later.' })
      if (resolutionPhotoUrl) row.resolution_photo_url = resolutionPhotoUrl
      const oldStatus = row.status
      row.status = status
      row.updated_at = new Date().toISOString()
      const changer = req.authSession.name || 'EcoReport Admin'
      const defaultNote = resolutionPhotoUrl ? 'After-cleanup photo proof attached by administrator.' : null
      mockUpdates.push({ id: randomUUID(), report_code: row.report_code, changed_by: changer, old_status: oldStatus, new_status: status, note: trimmedNote || defaultNote, created_at: row.updated_at })
    }
    saveCookieReport(req, res, row)
    const updates = mockUpdates
      .filter(u => u.report_code === row.report_code)
      .map(u => ({ id: u.id, report_id: u.report_code, changed_by: u.changed_by, old_status: u.old_status, new_status: u.new_status, note: u.note, created_at: u.created_at }))
    return res.json({ report: { ...reportFromRow(mockRowWithVotes(row, req), req.authSession), updates } })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const current = await client.query('SELECT id, status FROM reports WHERE report_code = $1 FOR UPDATE', [req.params.id])
    if (!current.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'Report not found.' }) }
    if (current.rows[0].status !== status || trimmedNote || resolutionPhotoUrl) {
      await client.query('UPDATE reports SET status = $1, resolution_photo_url = COALESCE($2, resolution_photo_url), updated_at = NOW() WHERE id = $3', [status, resolutionPhotoUrl, current.rows[0].id])
      const defaultNote = resolutionPhotoUrl ? 'After-cleanup photo proof attached by administrator.' : null
      await client.query('INSERT INTO report_status_updates (report_id, changed_by, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)', [current.rows[0].id, req.authSession.userId, current.rows[0].status, status, trimmedNote || defaultNote])
    }
    const { sql, baseParams } = buildReportSelect(req.authSession.userId)
    const report = await client.query(`${sql} WHERE r.id = $2`, [...baseParams, current.rows[0].id])
    const history = await client.query(`SELECT s.id, r.report_code AS report_id, COALESCE(u.name, 'Field Team') AS changed_by,
      s.old_status, s.new_status, s.note, s.created_at FROM report_status_updates s
      JOIN reports r ON r.id = s.report_id LEFT JOIN users u ON u.id = s.changed_by
      WHERE r.id = $1 ORDER BY s.created_at ASC`, [current.rows[0].id])
    await client.query('COMMIT')
    res.json({ report: { ...reportFromRow(report.rows[0], req.authSession), updates: history.rows } })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
})

app.get('/api/analytics/summary', requireUser, requireAdmin, async (req, res) => {
  const hasPg = await ensureDbReady()
  if (!hasPg) {
    const allReports = mergedMockReports(req)
    const counts = {}
    for (const r of allReports) counts[r.type] = (counts[r.type] || 0) + 1
    return res.json({
      summary: {
        total: allReports.length,
        pending: allReports.filter(r => r.status === 'Pending').length,
        in_progress: allReports.filter(r => r.status === 'In Progress').length,
        resolved: allReports.filter(r => r.status === 'Resolved').length,
        categories: Object.entries(counts).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
      },
    })
  }
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS total,
    COUNT(*) FILTER (WHERE status = 'Pending')::int AS pending,
    COUNT(*) FILTER (WHERE status = 'In Progress')::int AS in_progress,
    COUNT(*) FILTER (WHERE status = 'Resolved')::int AS resolved
    FROM reports`)
  const category = await pool.query('SELECT type, COUNT(*)::int AS count FROM reports GROUP BY type ORDER BY count DESC')
  res.json({ summary: { ...rows[0], categories: category.rows } })
})

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'API endpoint not found.' })
})

app.use((error, _req, res, _next) => {
  if (error instanceof DatabaseUnavailable) return res.status(503).json({ message: 'Private storage is unavailable.' })
  if (error instanceof PhotoError) return res.status(400).json({ message: 'Use a valid JPG, PNG, or WebP photo under 2 MB with reasonable dimensions.' })
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'Request is too large.' })
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid request body.' })
  if (error instanceof multer.MulterError) return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Photo must be smaller than the upload limit.' : 'The photo could not be uploaded.' })
  if (error.message === 'File type not allowed') return res.status(400).json({ message: 'Use a JPG, PNG, or WebP photo.' })
  console.error('EcoReport request failed.')
  res.status(500).json({ message: 'The server could not complete that request.' })
})

export { app, ensureDbReady }
export async function closePool() {
  if (pool) await pool.end()
}
export default app
