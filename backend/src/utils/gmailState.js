import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import { requireUserId } from './tenant.js'

const audience = 'ghostapply-gmail-oauth'

export function createGmailState(userId, secret) {
  return jwt.sign({ userId: requireUserId(userId), nonce: randomBytes(32).toString('hex') }, secret, {
    algorithm: 'HS256', audience, expiresIn: '10m',
  })
}

export function verifyGmailState(state, secret) {
  if (typeof state !== 'string') throw new Error('Missing Gmail OAuth state')
  const payload = jwt.verify(state, secret, { algorithms: ['HS256'], audience })
  requireUserId(payload.userId)
  if (typeof payload.nonce !== 'string' || !/^[a-f0-9]{64}$/.test(payload.nonce)) {
    throw new Error('Invalid Gmail OAuth nonce')
  }
  return payload.userId
}
