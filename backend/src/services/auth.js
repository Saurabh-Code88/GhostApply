import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import { HttpError } from '../utils/httpError.js'

const dummyHash = bcrypt.hashSync('ghostapply-public-dummy-comparison', 12)
export const tokenOptions = { algorithms: ['HS256'], issuer: 'ghostapply-v3', audience: 'ghostapply-api' }
export function accessToken(userId, secret) {
  return jwt.sign({ userId }, secret, { algorithm: 'HS256', issuer: tokenOptions.issuer,
    audience: tokenOptions.audience, subject: userId, expiresIn: '1h', jwtid: randomBytes(16).toString('hex') })
}
export function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name || null, location: user.location || null }
}
export function credentials(body, registration = false) {
  const allowed = registration ? ['email', 'password', 'name'] : ['email', 'password']
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) throw new HttpError(400, 'INVALID_INPUT', 'Invalid account request')
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'INVALID_INPUT', 'Enter a valid email address')
  const password = body.password
  if (typeof password !== 'string' || password.length < (registration ? 12 : 1) || Buffer.byteLength(password, 'utf8') > 72) {
    throw new HttpError(400, 'INVALID_INPUT', registration ? 'Password must be at least 12 characters and at most 72 UTF-8 bytes' : 'Invalid credentials format')
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length > 80)) throw new HttpError(400, 'INVALID_INPUT', 'Name must be at most 80 characters')
  return { email, password, name: body.name?.trim() || null }
}
export function createAuthService(prisma, secret) {
  return {
    async register(body) {
      const input = credentials(body, true)
      const password = await bcrypt.hash(input.password, 12)
      try {
        await prisma.user.create({ data: { id: `u_${Date.now()}_${randomBytes(6).toString('hex')}`,
          email: input.email, name: input.name, password } })
      } catch (error) {
        if (error.code !== 'P2002') throw error
      }
      // Same response for new and existing email addresses; no account disclosure.
      return { message: 'If registration can be completed, sign in with your credentials.' }
    },
    async login(body) {
      const input = credentials(body)
      const user = await prisma.user.findUnique({ where: { email: input.email } })
      const valid = await bcrypt.compare(input.password, user?.password || dummyHash)
      if (!user || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
      return { token: accessToken(user.id, secret), user: publicUser(user) }
    }
  }
}
