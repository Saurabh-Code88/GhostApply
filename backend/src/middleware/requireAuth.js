import jwt from 'jsonwebtoken'
import { requireUserId } from '../utils/tenant.js'
import { tokenOptions } from '../services/auth.js'
import { HttpError } from '../utils/httpError.js'

export function createRequireAuth(prisma, secret) {
  return async (req, res, next) => {
    let payload
    try {
      const header = req.headers.authorization
      if (typeof header !== 'string' || !header.startsWith('Bearer ')) throw new Error('Missing token')
      payload = jwt.verify(header.slice(7), secret, tokenOptions)
      if (!Number.isInteger(payload.exp) || payload.sub !== payload.userId || !payload.jti) throw new Error('Invalid access token')
      requireUserId(payload.userId)
    } catch { return next(new HttpError(401, 'UNAUTHORIZED', 'Sign in with a valid access token')) }
    try {
      const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: { id: true, email: true, name: true, location: true } })
      if (!user || user.id !== payload.userId) return next(new HttpError(401, 'UNAUTHORIZED', 'Sign in with a valid access token'))
      req.user = { userId: user.id }; req.account = user
      next()
    } catch { next(new HttpError(503, 'DATABASE_UNAVAILABLE', 'Account service is temporarily unavailable')) }
  }
}
