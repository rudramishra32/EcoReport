import sharp from 'sharp'

export class PhotoError extends Error {}
const formats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }
export async function sanitizePhoto(file) {
  try {
    if (!formats[file.mimetype] || !Buffer.isBuffer(file.buffer) || file.buffer.length > 2 * 1024 * 1024) throw new PhotoError()
    const image = sharp(file.buffer, { limitInputPixels: 12_000_000, failOn: 'warning', animated: false })
    const meta = await image.metadata()
    if (meta.format !== formats[file.mimetype] || !meta.width || !meta.height || meta.width * meta.height > 12_000_000 || (meta.pages || 1) !== 1) throw new PhotoError()
    // A fresh encode strips EXIF, GPS, XMP, ICC and original trailing bytes. Never retain the source file.
    const bytes = await image.rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer()
    if (bytes.length > 1024 * 1024) throw new PhotoError()
    return 'data:image/webp;base64,' + bytes.toString('base64')
  } catch { throw new PhotoError() }
}

// A fixed-window, capped per-process limiter. Not a distributed or durable quota.
export function boundedRateLimit({ limit, windowMs, maxKeys = 4096, now = Date.now }) {
  let entries = new Map()
  let expires = 0
  return (req, res, next) => {
    const time = now()
    if (time >= expires) { entries = new Map(); expires = time + windowMs }
    // Vercel supplies the trusted proxy hop; local deployments use the socket by default.
    const ip = req.ip || 'unknown'
    const count = entries.get(ip) || 0
    if (count >= limit || (!entries.has(ip) && entries.size >= maxKeys)) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((expires - time) / 1000))))
      return res.status(429).json({ message: 'Too many requests. Please try again later.' })
    }
    entries.set(ip, count + 1)
    next()
  }
}

export const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.tile.openstreetmap.org; connect-src 'self' https://nominatim.openstreetmap.org; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
export function securityHeaders({ demo, production }) {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Permissions-Policy', demo ? 'geolocation=(), camera=(), microphone=()' : 'geolocation=(self), camera=(), microphone=()')
    if (production) res.setHeader('Content-Security-Policy', contentSecurityPolicy)
    next()
  }
}
