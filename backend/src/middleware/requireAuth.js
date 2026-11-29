import { requireUserId } from '../utils/tenant.js'
// src/middleware/requireAuth.js
// JWT auth middleware — attach req.user to all protected routes

import jwt from 'jsonwebtoken'

export function requireAuth(req, res, next) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized — no token' })
  }

  const token = header.slice(7)
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET)
    if (payload.aud === 'ghostapply-gmail-oauth') throw new Error('OAuth state is not an access token')
    req.user = { userId: requireUserId(payload.userId), email: payload.email, name: payload.name }
    next()
  } catch {
    return res.status(401).json({ error: 'Unauthorized — invalid or expired token' })
  }
}
