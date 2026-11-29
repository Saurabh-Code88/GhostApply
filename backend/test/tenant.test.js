import test from 'node:test'
import assert from 'node:assert/strict'
import { jobWhere, logWhere, requireUserId, notFound } from '../src/utils/tenant.js'

test('job and log scopes always include the authenticated owner', () => {
  assert.deepEqual(jobWhere('user-b', 'job-a'), { id: 'job-a', userId: 'user-b' })
  assert.deepEqual(logWhere('user-b', 'log-a'), { id: 'log-a', job: { userId: 'user-b' } })
})
test('missing owner never produces an unscoped query', () => {
  for (const value of [undefined, null, '', ' ', 'default', 1]) {
    assert.throws(() => requireUserId(value), { status: 401 })
  }
  assert.equal(notFound().status, 404)
})
