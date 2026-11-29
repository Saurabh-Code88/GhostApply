import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { buildPoolConfig } from '../src/utils/dbConfig.js'
import { connectWithRetry } from '../src/utils/dbRetry.js'

test('native pg parsing preserves URL-encoded passwords and enforces TLS verification', () => {
  const config = buildPoolConfig('postgresql://test:p%40ss%3Aword@localhost:5433/test?sslmode=require&application_name=unit-test')
  const parsed = new pg.Client(config).connectionParameters
  assert.equal(parsed.password, 'p@ss:word')
  assert.equal(parsed.port, 5433)
  assert.equal(parsed.application_name, 'unit-test')
  assert.equal(parsed.ssl.rejectUnauthorized, true)
})
test('certificate verification requires an explicit opt-out', () => {
  const url = 'postgresql://test:fake@localhost/test?sslmode=require'
  assert.equal(buildPoolConfig(url, 'false').ssl.rejectUnauthorized, false)
  assert.equal(buildPoolConfig('postgresql://test:fake@localhost/test?sslmode=disable').ssl, false)
  assert.throws(() => buildPoolConfig('invalid'), /Invalid database/)
})
test('connection retries use bounded backoff and stop on success', async () => {
  let calls = 0
  const delays = []
  const connection = {}
  const result = await connectWithRetry({ connect: async () => {
    if (++calls < 3) throw new Error('synthetic failure')
    return connection
  } }, { sleep: async ms => delays.push(ms), warn() {} })
  assert.equal(result, connection)
  assert.deepEqual(delays, [2000, 4000])
})
test('connection retries fail after the configured limit without leaking errors', async () => {
  let calls = 0
  await assert.rejects(connectWithRetry({ connect: async () => {
    calls++
    throw new Error('do not expose this underlying error')
  } }, { attempts: 3, sleep: async () => {}, warn() {} }), /Database unavailable after bounded/)
  assert.equal(calls, 3)
})
