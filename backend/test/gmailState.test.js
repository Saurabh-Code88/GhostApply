import test from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { createGmailState, verifyGmailState } from '../src/utils/gmailState.js'
import { requireAuth } from '../src/middleware/requireAuth.js'

const secret = 'unit-test-only-signing-secret'
test('state is user-bound, signed, randomized and expires in ten minutes', () => {
  const state = createGmailState('user-a', secret)
  const payload = jwt.verify(state, secret)
  assert.equal(payload.exp - payload.iat, 600)
  assert.equal(verifyGmailState(state, secret), 'user-a')
  assert.notEqual(state, createGmailState('user-a', secret))
})
test('rejects absent, tampered, expired and wrong-purpose state', () => {
  for (const value of [undefined, '', createGmailState('user-a', 'wrong-secret'),
    jwt.sign({ userId: 'user-a', nonce: 'a'.repeat(64) }, secret, { audience: 'ghostapply-gmail-oauth', expiresIn: -1 }),
    jwt.sign({ userId: 'user-a' }, secret)]) {
    assert.throws(() => verifyGmailState(value, secret))
  }
})
test('OAuth state cannot authenticate API requests', () => {
  const previous = process.env.JWT_SECRET
  process.env.JWT_SECRET = secret
  try {
    let status
    requireAuth({ headers: { authorization: `Bearer ${createGmailState('user-a', secret)}` } },
      { status: value => { status = value; return { json() {} } } },
      () => assert.fail('OAuth state accepted as API access token'))
    assert.equal(status, 401)
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previous
  }
})
