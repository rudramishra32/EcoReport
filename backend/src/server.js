import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { app, closePool, ensureDbReady } from './app.js'

const portArgIndex = process.argv.indexOf('--port')
const cliPort = portArgIndex >= 0 ? Number(process.argv[portArgIndex + 1]) : NaN
const port = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000)
const rootDir = fileURLToPath(new URL('../..', import.meta.url))
const distDir = path.join(rootDir, 'dist')
const isProd = process.env.NODE_ENV === 'production'

if (!isProd) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({
    root: rootDir,
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
  })
  app.use((req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next()
    return vite.middlewares(req, res, next)
  })
} else if (existsSync(distDir)) {
  app.use('/assets', express.static(path.join(distDir, 'assets'), { maxAge: '365d', immutable: true }))
  app.use('/issues', express.static(path.join(distDir, 'issues'), { maxAge: '7d' }))
  app.use('/geo', express.static(path.join(distDir, 'geo'), { maxAge: '7d' }))
  app.use(express.static(distDir, { maxAge: '1h', setHeaders: (res, filePath) => { if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache') } }))
  app.use((req, res, next) => {
    if ((req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      return res.sendFile(path.join(distDir, 'index.html'))
    }
    next()
  })
}

const server = app.listen(port, isProd ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`EcoReport server listening on port ${port}`)
})

void ensureDbReady().then(usingPg => {
  console.log(`EcoReport storage ready (db: ${usingPg ? 'postgresql' : 'isolated demo store'})`)
}).catch(() => {
  console.error('Private storage unavailable; API requests fail closed.')
})

async function shutdown() {
  server.close()
  await closePool()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
