import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverLinkedIn, linkedInSnapshot, sourceFlags } from '../src/utils/linkedinDiscovery.js'
import { runSources, withSourcePage, assertSourceAccess } from '../src/utils/sourceRun.js'
import { executePipeline } from '../src/utils/pipelineRun.js'
import { validateLinkedInImport, importLinkedInJob } from '../src/utils/manualLinkedinImport.js'
import { runUserCommand } from '../src/scripts/userCommand.js'

const userId = 'u_1700000000000_abc123'
const job = { title: 'Backend developer', company: 'Example', description: 'Node.js PostgreSQL API development',
  url: 'https://www.linkedin.com/jobs/view/12345/', source: 'linkedin' }
function pageMock() {
  const frame = {}, listeners = new Map()
  const page = { address: 'https://www.linkedin.com/jobs/search/', text: '', blocked: false, navigations: 0,
    on: (event, fn) => listeners.set(event, fn), off: event => listeners.delete(event), mainFrame: () => frame,
    navigate: () => listeners.get('framenavigated')?.(frame), url: () => page.address,
    goto: async () => { page.navigations++; page.navigate(); return { status: () => 200 } },
    waitForTimeout: async () => {}, waitForLoadState: async () => {}, waitForFunction: async () => {},
    mouse: { wheel: async () => {} },
    locator: selector => ({ first() { return this }, isVisible: async () => page.blocked,
      innerText: async () => page.text, count: async () => selector === '.job-search-card' ? 1 : 0,
      evaluateAll: async () => [job] }), listeners }
  return page
}

test('MVP source defaults, explicit flags and LinkedIn-only override', () => {
  assert.deepEqual(sourceFlags({}), { linkedin: true, indeed: false })
  assert.deepEqual(sourceFlags({ LINKEDIN_ENABLED: 'false', INDEED_ENABLED: 'true' }), { linkedin: false, indeed: true })
  assert.deepEqual(sourceFlags({ INDEED_ENABLED: 'true' }, { linkedinOnly: true }), { linkedin: true, indeed: false })
  assert.throws(() => sourceFlags({ LINKEDIN_ENABLED: 'yes' }), /must be true or false/)
})
test('disabled sources never launch and do not degrade a healthy pipeline', async () => {
  const flags = sourceFlags({ LINKEDIN_ENABLED: 'false' })
  const sourced = await runSources({ linkedin: flags.linkedin ? () => assert.fail() : null, indeed: flags.indeed ? () => assert.fail() : null })
  const result = await executePipeline(userId, { hunt: async () => sourced,
    match: async () => ({ status: 'success' }), checkReplies: async () => ({}), logger: { log() {} } })
  assert.equal(result.status, 'success')
})
test('navigation context failure retries once and reacquires the page', async () => {
  const page = pageMock()
  let reads = 0
  const result = await discoverLinkedIn(page, ['backend'], { snapshot: async () => {
    if (++reads === 1) throw new Error('Execution context was destroyed')
    return [job]
  } })
  assert.equal(page.navigations, 2)
  assert.equal(result.length, 1)
  assert.equal(page.listeners.size, 0)
})
test('navigation during extraction discards stale snapshot and retries', async () => {
  const page = pageMock()
  let reads = 0
  const result = await discoverLinkedIn(page, ['backend'], { snapshot: async () => {
    if (++reads === 1) { page.navigate(); return [{ ...job, url: 'stale' }] }
    return [job]
  } })
  assert.equal(page.navigations, 2)
  assert.deepEqual(result, [job])
})
test('persistent navigation timeouts are bounded across both retry layers', async () => {
  const page = pageMock()
  page.goto = async () => { page.navigations++; throw new Error('Navigation timed out') }
  const result = await runSources({ linkedin: () => discoverLinkedIn(page, ['backend']) }, { sleep: () => assert.fail('No additional source retry') })
  assert.equal(page.navigations, 2)
  assert.equal(result.sources.linkedin.reason, 'timeout')
  assert.equal(result.sources.linkedin.diagnostic.phase, 'navigation')
})
for (const path of ['login', 'authwall', 'checkpoint', 'challenge']) {
  test(`${path} redirect stops without extraction or retry`, async () => {
    const page = pageMock()
    page.address = `https://www.linkedin.com/${path}`
    await assert.rejects(discoverLinkedIn(page, ['backend'], { snapshot: () => assert.fail('Restricted') }), error => error.reason === 'login_wall')
    assert.equal(page.navigations, 1)
    assert.equal(page.listeners.size, 0)
  })
}
test('expired sessions, CAPTCHA and rate limits stop explicitly', async () => {
  const page = pageMock()
  page.text = 'Your session has expired. Sign in to continue.'
  await assert.rejects(assertSourceAccess(page), error => error.reason === 'access_restricted')
  page.text = ''; page.blocked = true
  await assert.rejects(assertSourceAccess(page), error => error.reason === 'access_restricted')
  await assert.rejects(assertSourceAccess(page, { status: () => 429 }), error => error.reason === 'rate_limited')
})
test('partial results survive a later restriction and browser/context always close', async () => {
  const page = pageMock(), closed = []
  let reads = 0
  const browser = { newContext: async () => ({ newPage: async () => page, close: async () => closed.push('context') }), close: async () => closed.push('browser') }
  const result = await runSources({ linkedin: () => withSourcePage(async () => browser, p => discoverLinkedIn(p, ['backend'], {
    snapshot: async () => { if (++reads === 2) { page.address = 'https://www.linkedin.com/authwall'; await assertSourceAccess(page) } return [job] }
  })) })
  assert.deepEqual(result.jobs, [job])
  assert.equal(result.sources.linkedin.status, 'skipped')
  assert.deepEqual(closed, ['context', 'browser'])
})
test('browser resources close after successful empty discovery', async () => {
  const page = pageMock(), closed = []
  const jobs = await withSourcePage(async () => ({ newContext: async () => ({ newPage: async () => page, close: async () => closed.push('context') }), close: async () => closed.push('browser') }),
    p => discoverLinkedIn(p, ['backend'], { snapshot: async () => [] }))
  assert.deepEqual(jobs, [])
  assert.deepEqual(closed, ['context', 'browser'])
})
test('unknown empty layout fails; explicit no-results page is empty', async () => {
  const page = pageMock()
  page.locator = selector => ({ first() { return this }, isVisible: async () => false, innerText: async () => page.text,
    count: async () => 0, evaluateAll: async () => [] })
  await assert.rejects(linkedInSnapshot(page), /layout unavailable/)
  page.text = 'No jobs found'
  assert.deepEqual(await linkedInSnapshot(page), [])
})
test('manual validation requires original LinkedIn URL and bounded job details', () => {
  assert.equal(validateLinkedInImport({ ...job, url: 'https://in.linkedin.com/jobs/view/backend-developer-12345?trackingId=discard' }).url, job.url)
  for (const url of ['https://linkedin.com.evil.test/jobs/view/12345', 'http://www.linkedin.com/jobs/view/12345', 'https://user:pass@linkedin.com/jobs/view/12345', 'https://linkedin.com/feed/', 'file:///jobs/view/12345']) {
    assert.throws(() => validateLinkedInImport({ ...job, url }))
  }
  for (const input of [null, {}, { ...job, title: '' }, { ...job, description: '' }, { ...job, title: 'a'.repeat(201) }]) assert.throws(() => validateLinkedInImport(input))
})
test('manual import scopes storage and matching to authenticated owner; no browser or URL fetch', async () => {
  let reads = 0, writes = 0, matches = 0
  const result = await importLinkedInJob({ ...job, userId: 'another-user' }, userId, {
    prisma: { job: { findFirst: async query => { reads++; assert.equal(query.where.userId, userId); return null } } },
    saveJobs: async (jobs, owner) => { writes++; assert.equal(owner, userId); assert.equal(jobs[0].source, 'linkedin'); return { saved: 1, jobIds: ['saved'] } },
    match: async (owner, options) => { matches++; assert.equal(owner, userId); assert.deepEqual(options.freshJobIds, ['saved']); return { status: 'success', jobsScored: 1 } }
  })
  assert.equal(result.imported, true)
  assert.deepEqual([reads, writes, matches], [1, 1, 1])
})
test('own duplicate is reused; unmatched persistence conflicts do not claim success', async () => {
  const services = { prisma: { job: { findFirst: async () => ({ id: 'own' }) } }, saveJobs: () => assert.fail('No duplicate write'), match: async () => ({ status: 'success' }) }
  assert.equal((await importLinkedInJob(job, userId, services)).imported, false)
  services.prisma.job.findFirst = async () => null
  services.saveJobs = async () => ({ saved: 0, jobIds: [] })
  await assert.rejects(importLinkedInJob(job, userId, services), error => error.status === 409)
})
test('manual import reports saved job when resume, embedding or matching fails', async () => {
  const result = await importLinkedInJob(job, userId, { prisma: { job: { findFirst: async () => null } },
    saveJobs: async () => ({ saved: 1, jobIds: ['saved'] }), match: async () => { throw new Error('Private resume details must not escape') } })
  assert.equal(result.saved, 1)
  assert.equal(result.matching.status, 'failed')
  assert.ok(!JSON.stringify(result).includes('Private resume'))
})
test('manual import rejects invalid owner before any access', async () => {
  await assert.rejects(importLinkedInJob(job, 'default', { prisma: null }))
})
test('LinkedIn-only CLI reuses validated owner and closes database clients', async () => {
  let closed = 0
  await runUserCommand([userId], 'linkedin', async mode => {
    assert.equal(mode, 'linkedin')
    return { prisma: { user: { findUnique: async () => ({ id: userId }) }, $disconnect: async () => { closed++ } },
      pool: { end: async () => { closed++ } }, run: async owner => { assert.equal(owner, userId) } }
  })
  assert.equal(closed, 2)
})


test('login redirect while readiness times out is not retried', async () => {
  const page = pageMock()
  const result = await runSources({ linkedin: () => discoverLinkedIn(page, ['backend'], { snapshot: async () => {
    page.address = 'https://www.linkedin.com/login'
    throw new Error('Timeout waiting for job cards')
  } }) })
  assert.equal(page.navigations, 1)
  assert.equal(result.sources.linkedin.status, 'skipped')
  assert.equal(result.sources.linkedin.reason, 'login_wall')
})

test('real locator extraction preserves existing card fields and filters closed/senior roles', async () => {
  const page = pageMock()
  const card = title => ({ innerText: title,
    querySelector: selector => ({ innerText: selector === '.base-search-card__title' ? title : selector === '.base-search-card__subtitle' ? 'Example' : 'India',
      href: job.url, getAttribute: () => '2026-11-29' }) })
  const baseLocator = page.locator
  page.locator = selector => {
    const locator = baseLocator(selector)
    if (selector === '.job-search-card') locator.evaluateAll = async fn => fn([card('Backend developer'), card('Senior engineer'), card('no longer accepting applications')])
    return locator
  }
  const result = await linkedInSnapshot(page)
  assert.equal(result.length, 1)
  assert.equal(result[0].title, job.title)
  assert.equal(result[0].company, 'Example')
  assert.equal(result[0].source, 'linkedin')
})
