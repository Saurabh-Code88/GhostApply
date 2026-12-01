import express from 'express'
import { HttpError, asyncRoute } from '../utils/httpError.js'
import { rateLimit } from '../middleware/security.js'
import { indiaDayBounds } from '../utils/jobDates.js'
import { ROLE_CATEGORIES, EXPERIENCE_LEVELS, EMPLOYMENT_TYPES } from '../utils/jobDocument.js'
import { jobWhere } from '../utils/tenant.js'

const selected = { id: true, title: true, company: true, location: true, salary: true,
  description: true, url: true, source: true, postedAt: true, createdAt: true, lastFetchedAt: true, providerUpdatedAt: true,
  department: true, employmentType: true, roleCategory: true, experienceLevel: true, locationEligibility: true, embeddingStale: true }
export function createJobsRouter(prisma, { ingestion, fetchLimits = {}, indexWorker } = {}) {
  const router = express.Router()
  router.post('/fetch', rateLimit({ maximum: 2, windowMs: 15 * 60000, ...fetchLimits, key: req => req.user.userId }), asyncRoute(async (req, res) => {
    if (Object.keys(req.query).length || (req.body && (Array.isArray(req.body) || typeof req.body !== 'object' || Object.keys(req.body).length))) throw new HttpError(400, 'INVALID_INPUT', 'Fetch uses the configured watchlist; no request options are accepted')
    const summary = await ingestion.fetch(req.user.userId)
    if(summary.companiesSucceeded>0)indexWorker?.wake()
    res.status(summary.status === 'failed' ? 503 : 200).json({ ...(summary.status === 'failed' ? { error: { code: 'GREENHOUSE_UNAVAILABLE', message: 'No company boards could be retrieved; retry later' } } : {}), summary })
  }))
  router.get('/stats', asyncRoute(async (req, res) => {
    const where = { userId: req.user.userId, source: 'greenhouse' }
    const [total, today, companies, account] = await Promise.all([
      prisma.job.count({ where }), prisma.job.count({ where: { ...where, createdAt: indiaDayBounds() } }),
      prisma.job.groupBy({ by: ['company'], where }),
      prisma.user.findUnique({ where: { id: req.user.userId }, select: { lastGreenhouseFetchAt: true } })
    ])
    res.json({ total, today, companies: companies.length, lastSuccessfulFetchAt: account?.lastGreenhouseFetchAt || null, timezone: 'Asia/Kolkata' })
  }))
  router.get('/', asyncRoute(async (req, res) => {
    const allowed = ['page', 'limit', 'q', 'source', 'location', 'today', 'roleCategory', 'experienceLevel', 'employmentType', 'locationEligibility']
    if (Object.keys(req.query).some(key => !allowed.includes(key))) throw new HttpError(400, 'INVALID_QUERY', 'Unsupported job filter')
    const number = (name, fallback, maximum) => {
      const value = req.query[name]
      if (value === undefined) return fallback
      if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || Number(value) > maximum) throw new HttpError(400, 'INVALID_QUERY', `Invalid ${name}`)
      return Number(value)
    }
    const text = name => {
      const value = req.query[name]
      if (value === undefined) return undefined
      if (typeof value !== 'string' || !value.trim() || value.length > 100) throw new HttpError(400, 'INVALID_QUERY', `Invalid ${name}`)
      return value.trim()
    }
    const page = number('page', 1, 100000), limit = number('limit', 20, 100)
    const q = text('q'), source = text('source'), location = text('location')
    if (req.query.today !== undefined && !['true', 'false'].includes(req.query.today)) throw new HttpError(400, 'INVALID_QUERY', 'today must be true or false')
    const metadata = {}
    for (const [name, values] of [['roleCategory', ROLE_CATEGORIES], ['experienceLevel', EXPERIENCE_LEVELS], ['employmentType', EMPLOYMENT_TYPES], ['locationEligibility', ['india', 'india_remote', 'unknown', 'other']]]) {
      if (req.query[name] === undefined) continue
      if (typeof req.query[name] !== 'string' || !values.includes(req.query[name])) throw new HttpError(400, 'INVALID_QUERY', `Invalid ${name}`)
      metadata[name] = req.query[name]
    }
    const where = { ...metadata, userId: req.user.userId, ...(source ? { source } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(q ? { OR: ['title', 'company', 'description'].map(field => ({ [field]: { contains: q, mode: 'insensitive' } })) } : {}),
      ...(req.query.today === 'true' ? { createdAt: indiaDayBounds() } : {}) }
    const [jobs, total] = await Promise.all([prisma.job.findMany({ where, select: selected,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }), prisma.job.count({ where })])
    res.json({ jobs, total, page, limit, todayTimezone: 'Asia/Kolkata' })
  }))
  router.get('/:id', asyncRoute(async (req, res) => {
    const job = await prisma.job.findFirst({ where: jobWhere(req.user.userId, req.params.id), select: selected })
    if (!job) throw new HttpError(404, 'NOT_FOUND', 'Job not found')
    res.json({ job })
  }))
  return router
}
