import express from 'express'
import { createAuthService, publicUser } from '../services/auth.js'
import { rateLimit, accountKey } from '../middleware/security.js'
import { asyncRoute } from '../utils/httpError.js'

export function createAuthRouter(prisma, secret, requireAuth, limits = {}) {
  const router = express.Router(), auth = createAuthService(prisma, secret)
  const byIp = rateLimit({ maximum: 20, ...limits })
  const byAccount = rateLimit({ maximum: 10, ...limits, key: accountKey })
  router.post('/register', byIp, byAccount, asyncRoute(async (req, res) => res.status(202).json(await auth.register(req.body))))
  router.post('/login', byIp, byAccount, asyncRoute(async (req, res) => res.json(await auth.login(req.body))))
  router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.account) }))
  // No reset, security-question, OAuth or onboarding endpoint is registered.
  return router
}
