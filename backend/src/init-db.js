import 'dotenv/config'
import { loadSecurityConfig } from './security-config.js'

try {
  const config = loadSecurityConfig()
  if (config.mode !== 'private') throw new Error('Database initialization is for explicit private mode only.')
  const { ensureDbReady, closePool } = await import('./app.js')
  try {
    await ensureDbReady()
    console.log('Private database initialization complete.')
  } finally {
    await closePool()
  }
} catch {
  console.error('Database initialization refused or unavailable; review private configuration.')
  process.exitCode = 1
}
