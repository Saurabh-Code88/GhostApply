import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Isolate the real module logic from Prisma, environment files and network pools.
function loadClient(pool) {
  const source = readFileSync(new URL('../src/db/client.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/export (const|async function)/g, '$1')
    .replace('export default pool', 'globalThis.api = { initDB, getDBHealth }')
  const context = {
    pg: { Pool: class { constructor() { return pool } } },
    PrismaClient: class {}, buildPoolConfig: () => ({}),
    connectWithRetry: () => pool.connect(), requireUserId: value => value,
    process: { env: {} }, console: { log() {}, warn() {} },
  }
  runInNewContext(source, context)
  return context.api
}

test('health becomes ready only after read-only vector schema verification succeeds', async () => {
  const pool = { on() {}, query: async () => ({}), connect: async () => ({ query: async sql => { assert.ok(sql.trim().startsWith('SELECT')); return { rows: [{ extension: true, columns: true }] } }, release() {} }) }
  const api = loadClient(pool)
  assert.equal((await api.getDBHealth()).vector, 'not_ready')
  await api.initDB()
  assert.equal((await api.getDBHealth()).vector, 'ready')
  pool.query = async () => { throw new Error('offline') }
  const health = await api.getDBHealth()
  assert.equal(health.db, 'down')
  assert.equal(health.vector, 'not_ready')
})
test('vector inspection failure leaves health not_ready and releases the client', async () => {
  let released = false
  const api = loadClient({ on() {}, query: async () => ({}), connect: async () => ({
    query: async () => { throw new Error('extension permission denied') },
    release() { released = true },
  }) })
  await api.initDB()
  assert.equal((await api.getDBHealth()).vector, 'not_ready')
  assert.equal(released, true)
})
