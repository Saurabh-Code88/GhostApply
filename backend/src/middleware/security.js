import { createHash } from 'node:crypto'
import { HttpError } from '../utils/httpError.js'

// A bounded single-instance limiter, intentionally independent of Redis.
export function rateLimit({ maximum = 20, windowMs = 15 * 60 * 1000, capacity = 10000,
  key = req => req.ip, now = Date.now } = {}) {
  const buckets = new Map()
  return (req, res, next) => {
    const time = now()
    for (const [id, bucket] of buckets) if (bucket.until <= time) buckets.delete(id)
    const id = key(req)
    if (!buckets.has(id) && buckets.size >= capacity) return next(new HttpError(503, 'RATE_LIMIT_CAPACITY', 'Please retry later'))
    const bucket = buckets.get(id) || { count: 0, until: time + windowMs }
    bucket.count++; buckets.set(id, bucket)
    res.set('RateLimit-Limit', String(maximum))
    res.set('RateLimit-Remaining', String(Math.max(0, maximum - bucket.count)))
    if (bucket.count > maximum) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.until - time) / 1000))))
      return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests; retry later'))
    }
    next()
  }
}
export const accountKey = req => createHash('sha256').update(
  typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : 'invalid').digest('hex')

export function securityHeaders(req, res, next) {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cache-Control': 'no-store' })
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  next()
}
