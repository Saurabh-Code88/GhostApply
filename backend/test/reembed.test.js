import test from 'node:test'
import assert from 'node:assert/strict'
import { parseArgs, runReembed } from '../src/scripts/reembed.js'

const userId = 'c' + 'a'.repeat(24)
const logger = { log() {}, warn() {} }
test('requires a valid explicit owner or explicit --all', () => {
  for (const args of [[], ['default'], ['../path'], ['--all', userId], ['--unknown'], ['--force'], [userId, userId]]) {
    assert.throws(() => parseArgs(args), /Usage:/)
  }
  assert.equal(parseArgs([userId]).userId, userId)
  assert.deepEqual(parseArgs(['--all', '--force']), { all: true, force: true, userId: null })
  assert.equal(parseArgs(['123']).userId, '123')
})

function database(count = 5) {
  const resumes = Array.from({ length: count }, (_, i) => ({ id: `r${i}`, userid: userId, updatedat: new Date(0), content: `resume ${i}`, has_embedding: true }))
  const writes = []
  const limits = []
  return { writes, limits, query: async (sql, args) => {
    if (sql.startsWith('UPDATE')) { writes.push(args); return { rowCount: 1 } }
    assert.equal(args[0], userId)
    limits.push(args[2])
    return { rows: sql.includes('FROM resumes') ? resumes.filter(row => row.id > args[1]).slice(0, args[2]) : [] }
  } }
}
test('small batches remain owner-scoped, resume from markers, and force bypasses them', async () => {
  const pool = database()
  let generated = 0
  let saved = 0
  const checkpoint = {}
  const options = parseArgs([userId])
  const dependencies = { pool, options, checkpoint, batchSize: 2, logger,
    generate: async () => { generated++; return Array(384).fill(0.1) },
    saveCheckpoint: async () => { saved++ },
  }
  assert.equal((await runReembed(dependencies)).updated, 5)
  assert.ok(pool.limits.every(limit => limit === 2))
  assert.ok(pool.writes.every(args => args[2] === userId))
  assert.equal(saved, 5)
  assert.equal((await runReembed(dependencies)).skipped, 5)
  assert.equal(generated, 5)
  assert.equal((await runReembed({ ...dependencies, options: { ...options, force: true } })).updated, 5)
  assert.equal(generated, 10)
})
test('failed embeddings are not checkpointed and are retried on the next run', async () => {
  const checkpoint = {}
  const dependencies = { pool: database(1), options: parseArgs([userId]), checkpoint, logger }
  const failed = await runReembed({ ...dependencies, generate: async () => { throw new Error('mock inference failure') } })
  assert.equal(failed.failed, 1)
  assert.equal(Object.keys(checkpoint).length, 0)
  assert.equal((await runReembed({ ...dependencies, generate: async () => Array(384).fill(0) })).updated, 1)
})

test('jobs use the same text fields and failed guarded updates do not get a marker', async () => {
  const checkpoint = {}
  let text
  const row = { id: 'j1', userid: userId, updatedat: new Date(0), title: 'Developer', company: 'Example', location: 'India', salary: '', description: 'Build APIs' }
  const pool = { query: async (sql, args) => {
    if (sql.startsWith('UPDATE')) return { rowCount: 0 }
    return { rows: sql.includes('FROM jobs') && !args[1] ? [row] : [] }
  } }
  const result = await runReembed({ pool, options: parseArgs([userId]), checkpoint, logger,
    generate: async input => { text = input; return Array(384).fill(0) },
  })
  assert.equal(text, 'Developer Example India Build APIs')
  assert.equal(result.failed, 1)
  assert.equal(Object.keys(checkpoint).length, 0)
})
