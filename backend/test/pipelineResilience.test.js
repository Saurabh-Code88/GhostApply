import test from 'node:test'
import assert from 'node:assert/strict'
import { runSources, withSourcePage, SourceRestriction, assertSourceAccess } from '../src/utils/sourceRun.js'
import { executePipeline } from '../src/utils/pipelineRun.js'
import { runUserCommand } from '../src/scripts/userCommand.js'
import { pipelineUserId } from '../src/utils/pipelineUser.js'
import { readFileSync } from 'node:fs'
const user = 'u_1700000000000_abc123'
const logger = { log() {} }
const fail = async () => { throw new Error('Scraper failed') }
for (const failedSource of ['linkedin', 'indeed']) {
  test(`${failedSource} failure preserves the other source`, async () => {
    const healthy = failedSource === 'linkedin' ? 'indeed' : 'linkedin'
    const result = await runSources({ [failedSource]: fail, [healthy]: async () => [{ id: 'job' }] })
    assert.equal(result.sources[failedSource].status, 'failed')
    assert.equal(result.sources[healthy].status, 'success')
    assert.equal(result.jobs.length, 1)
  })
}
test('both sources fail but matching still considers existing records', async () => {
  const sourced = await runSources({ indeed: fail, linkedin: fail })
  let matched = false
  const result = await executePipeline(user, { hunt: async () => ({ ...sourced, total: 0, saved: 0, jobIds: [] }),
    match: async (id, options) => { assert.equal(id, user); assert.deepEqual(options.freshJobIds, []); matched = true; return { status: 'success', existingJobsConsidered: 4 } },
    checkReplies: async () => ({}), logger })
  assert.ok(matched)
  assert.equal(result.status, 'degraded')
  assert.equal(result.matching.existingJobsConsidered, 4)
})
test('empty sources are distinct from failures and still invoke matching', async () => {
  const sourced = await runSources({ indeed: async () => [], linkedin: async () => [] })
  assert.equal(sourced.sources.indeed.status, 'empty')
  assert.equal(sourced.sources.linkedin.status, 'empty')
  let matches = 0
  await executePipeline(user, { hunt: async () => sourced, match: async () => { matches++; return { status: 'success' } }, checkReplies: async () => ({}), logger })
  assert.equal(matches, 1)
})
test('fatal sourcing errors still attempt matching and remain visible', async () => {
  let matches = 0
  await assert.rejects(executePipeline(user, { hunt: fail, match: async () => { matches++; return { status: 'success' } }, checkReplies: async () => ({}), logger }), error => error.summary.status === 'failed')
  assert.equal(matches, 1)
})
test('restrictions are not retried and transient context errors retry once', async () => {
  let restricted = 0, transient = 0
  const result = await runSources({ indeed: async () => { restricted++; throw new SourceRestriction('login_wall') },
    linkedin: async () => { transient++; throw new Error('Execution context was destroyed') } }, { sleep: async () => {} })
  assert.equal(restricted, 1)
  assert.equal(transient, 2)
  assert.equal(result.sources.indeed.status, 'skipped')
  assert.equal(result.sources.linkedin.reason, 'context_destroyed')
})
test('browser closes even if context creation fails', async () => {
  let closed = false
  await assert.rejects(withSourcePage(async () => ({ newContext: fail, close: async () => { closed = true } }), fail))
  assert.ok(closed)
})
test('login walls and denied responses stop before extraction', async () => {
  const page = { url: () => 'https://www.linkedin.com/authwall', evaluate: () => assert.fail('No extraction on login wall') }
  await assert.rejects(assertSourceAccess(page), error => error.reason === 'login_wall')
  await assert.rejects(assertSourceAccess(page, { status: () => 403 }), error => error.reason === 'access_denied')
})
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
  inspect(new URL('../src/agents/matchAgent.js', import.meta.url))
})

test('partial source results are retained and not retried', async () => {
  let calls = 0
  const result = await runSources({ linkedin: async () => {
    calls++
    const error = new Error('Execution context was destroyed')
    error.partialJobs = [{ id: 'collected' }]
    throw error
  } }, { sleep: async () => {} })
  assert.equal(calls, 1)
  assert.equal(result.jobs.length, 1)
  assert.equal(result.sources.linkedin.status, 'failed')
})
test('Groq cooldown honors seconds, milliseconds and HTTP dates', async () => {
  const { groqCooldownMs } = await import('../src/utils/groqCooldown.js')
  assert.equal(groqCooldownMs({ 'retry-after': '120' }), 120000)
  assert.equal(groqCooldownMs({ 'retry-after-ms': '2500' }), 2500)
  assert.equal(groqCooldownMs({ 'retry-after': new Date(100000).toUTCString() }, 0), 100000)
  assert.equal(groqCooldownMs({}), 60000)
})
