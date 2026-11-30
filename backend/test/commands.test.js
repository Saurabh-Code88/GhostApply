import test from 'node:test'
import assert from 'node:assert/strict'
import { runUserCommand } from '../src/scripts/userCommand.js'
import { pipelineUserId } from '../src/utils/pipelineUser.js'
import { readFileSync } from 'node:fs'
const user = 'u_1700000000000_abc123'
test('missing or invalid CLI user IDs fail before service loading', async () => {
  for (const args of [[], ['default'], ['c' + 'a'.repeat(24)], ['../file'], [user, 'extra']]) {
    await assert.rejects(runUserCommand(args, 'match', () => assert.fail('Must not load services')))
  }
  assert.equal(pipelineUserId(user), user)
})
test('independent matching invokes only matching and closes both clients', async () => {
  const closed = []
  const result = await runUserCommand([user], 'match', async mode => {
    assert.equal(mode, 'match')
    return { prisma: { user: { findUnique: async query => { assert.equal(query.where.id, user); return { id: user } } }, $disconnect: async () => closed.push('prisma') },
      pool: { end: async () => closed.push('pg') }, run: async id => { assert.equal(id, user); return { jobsScored: 2 } } }
  })
  assert.equal(result.jobsScored, 2)
  assert.deepEqual(closed.sort(), ['pg', 'prisma'])
})
test('unknown user validation still closes connections', async () => {
  let closed = 0
  await assert.rejects(runUserCommand([user], 'match', async () => ({ prisma: { user: { findUnique: async () => null }, $disconnect: async () => { closed++ } },
    pool: { end: async () => { closed++ } }, run: () => assert.fail('Unknown user cannot match') })))
  assert.equal(closed, 2)
})
test('matching static imports never include browser, scraper or scheduler modules', () => {
  const visited = new Set()
  function inspect(url) {
    if (visited.has(url.href)) return
    visited.add(url.href)
    for (const match of readFileSync(url, 'utf8').matchAll(/^import .*?from ['"]([^'"]+)['"]/gm)) {
      assert.ok(!/playwright|huntAgent|scheduler|browser/.test(match[1]), match[1])
      if (match[1].startsWith('.')) inspect(new URL(match[1], url))
    }
  }
  inspect(new URL('../src/services/matching.js', import.meta.url))
})

test('Groq cooldown honors seconds, milliseconds and HTTP dates', async () => {
  const { groqCooldownMs } = await import('../src/utils/groqCooldown.js')
  assert.equal(groqCooldownMs({ 'retry-after': '120' }), 120000)
  assert.equal(groqCooldownMs({ 'retry-after-ms': '2500' }), 2500)
  assert.equal(groqCooldownMs({ 'retry-after': new Date(100000).toUTCString() }, 0), 100000)
  assert.equal(groqCooldownMs({}), 60000)
})
