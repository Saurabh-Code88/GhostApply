import express from 'express'
import { HttpError, asyncRoute } from '../utils/httpError.js'
import { jobWhere } from '../utils/tenant.js'

const selected = { id: true, title: true, company: true, location: true, salary: true,
  description: true, url: true, source: true, postedAt: true, createdAt: true }
export function createJobsRouter(prisma) {
  const router = express.Router()
  router.get('/', asyncRoute(async (req, res) => {
    const allowed = ['page', 'limit', 'q', 'source', 'location', 'today']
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
    const start = new Date(); start.setUTCHours(0, 0, 0, 0)
    const end = new Date(start.getTime() + 86400000)
    const where = { userId: req.user.userId, ...(source ? { source } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(q ? { OR: ['title', 'company', 'description'].map(field => ({ [field]: { contains: q, mode: 'insensitive' } })) } : {}),
      ...(req.query.today === 'true' ? { createdAt: { gte: start, lt: end } } : {}) }
    const [jobs, total] = await Promise.all([prisma.job.findMany({ where, select: selected,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }), prisma.job.count({ where })])
    res.json({ jobs, total, page, limit, todayTimezone: 'UTC' })
  }))
  router.get('/:id', asyncRoute(async (req, res) => {
    const job = await prisma.job.findFirst({ where: jobWhere(req.user.userId, req.params.id), select: selected })
    if (!job) throw new HttpError(404, 'NOT_FOUND', 'Job not found')
    res.json({ job })
  }))
  return router
}
