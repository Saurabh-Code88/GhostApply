import test from 'node:test'
import assert from 'node:assert/strict'
import { createLinkedInDebug, sanitizedUrl, sanitizedText, sanitizedStack, failureOrigin } from '../src/utils/linkedinDebug.js'
import { discoverLinkedIn, linkedInSnapshot } from '../src/utils/linkedinDiscovery.js'
import { sourceReason } from '../src/utils/sourceRun.js'
import { diagnosticKeyword, runDiagnostic } from '../src/scripts/linkedinDebug.js'
import { readFileSync } from 'node:fs'

function fixture() {
  const events = new Map(), records = [], shots = []
  const frame = { url: () => page.address }
  const page = { address: 'https://www.linkedin.com/jobs/search/?token=PRIVATE', body: 'Guest job search',
    on: (name, fn) => events.set(name, fn), off: name => events.delete(name), mainFrame: () => frame,
    url: () => page.address, title: async () => 'Jobs | LinkedIn',
    goto: async () => { events.get('framenavigated')?.(frame); return { status: () => 200 } },
    waitForLoadState: async () => {}, waitForFunction: async () => {}, waitForTimeout: async () => {}, mouse: { wheel: async () => {} },
    screenshot: async options => { shots.push(options) },
    locator: selector => ({ first() { return this }, isVisible: async () => false, innerText: async () => page.body,
      count: async () => selector === '.job-search-card' ? 1 : 0, evaluateAll: async () => [] }) }
  return { page, frame, events, records, shots, options: { enabled: true, emit: record => records.push(record), directory: 'local-diagnostics' } }
}

test('URLs drop userinfo, query strings and fragments; credential text and stack payloads are masked', () => {
  const url = 'https://user:pass@www.linkedin.com/authwall?sessionToken=PRIVATE#PRIVATE'
  assert.equal(sanitizedUrl(url), 'https://www.linkedin.com/authwall')
  const output = sanitizedText(`goto ${url} GROQ_API_KEY=gsk_PRIVATE password=PRIVATE Bearer PRIVATE person@example.com`)
  assert.ok(!/PRIVATE|user:pass|person@example/.test(output))
  const stack = sanitizedStack({ stack: `Error: goto ${url}
    at run (C:\\Users\\Private Name\\project\\module.js:12:3)
Call log:
  cookie=PRIVATE
  resume content=PRIVATE` })
  assert.ok(stack.includes('module.js:12:3'))
  assert.ok(!/PRIVATE|Private Name|cookie|resume content/.test(stack))
})
test('debug off creates no subscriptions, probes, files or screenshot', async () => {
  const debug = createLinkedInDebug(new Proxy({}, { get: () => assert.fail('Debug off must not touch page') }), { enabled: false, emit: () => assert.fail() })
  assert.equal(await debug.operation('plain', async () => 42), 42)
  debug.navigation()
  await debug.state(); await debug.failure(new Error('failure')); await debug.close()
})
test('main document statuses and redirect destinations are recorded without headers or secrets', async () => {
  const f = fixture(), debug = createLinkedInDebug(f.page, f.options)
  const previous = { url: () => 'https://www.linkedin.com/jobs/search/?secret=PRIVATE' }
  f.events.get('response')({ request: () => ({ isNavigationRequest: () => true, frame: () => f.frame, redirectedFrom: () => previous }),
    url: () => 'https://www.linkedin.com/jobs/search/?token=PRIVATE', status: () => 302,
    headerValue: async name => { assert.equal(name, 'location'); return '/authwall?token=PRIVATE' } })
  debug.navigation(f.frame)
  await debug.close()
  assert.ok(f.records.some(record => record.event === 'document_response' && record.status === 302))
  assert.ok(f.records.some(record => record.event === 'http_redirect' && record.to === 'https://www.linkedin.com/authwall'))
  assert.ok(f.records.some(record => record.event === 'main_frame_navigation' && record.timestamp))
  assert.ok(!JSON.stringify(f.records).includes('PRIVATE'))
  assert.ok(!f.events.has('response'))
})
test('subframes and non-document responses are excluded', async () => {
  const f = fixture(), debug = createLinkedInDebug(f.page, f.options)
  for (const navigation of [true, false]) f.events.get('response')({ request: () => ({ isNavigationRequest: () => navigation, frame: () => ({}) }) })
  await debug.close()
  assert.equal(f.records.length, 0)
})
test('failure captures exact operation, sanitized stack, title, cards and masked screenshot', async () => {
  const f = fixture(), debug = createLinkedInDebug(f.page, f.options)
  let caught
  try { await debug.operation('job_cards.evaluateAll', async () => { throw new Error('Execution context was destroyed at https://linkedin.com/jobs/search/?token=PRIVATE') }) } catch (error) { caught = error }
  await debug.failure(caught, { reason: sourceReason(caught) }); await debug.close()
  const failure = f.records.find(record => record.event === 'failure')
  assert.equal(failure.operation, 'job_cards.evaluateAll')
  assert.equal(failure.origin, 'playwright_operation')
  const state = f.records.find(record => record.event === 'page_state')
  assert.equal(state.title, 'Jobs | LinkedIn'); assert.equal(state.jobCards, 1)
  assert.equal(state.loginWall, false); assert.equal(state.captcha, false)
  assert.ok(!JSON.stringify(f.records).includes('PRIVATE'))
  assert.equal(f.shots.length, 1); assert.equal(f.shots[0].fullPage, false)
  assert.equal(f.shots[0].mask.length, 1); assert.equal(f.shots[0].timeout, 3000)
})
test('failed probes and screenshots remain best effort and do not replace the original failure', async () => {
  const f = fixture(), debug = createLinkedInDebug(f.page, f.options)
  f.page.title = async () => { throw new Error('Context gone') }
  f.page.screenshot = async () => { throw new Error('Page closed') }
  await debug.failure(new Error('original'), {}); await debug.close()
  assert.ok(f.records.some(record => record.event === 'probe_unavailable' && record.probe === 'page.title'))
  assert.ok(f.records.some(record => record.event === 'failure_screenshot_unavailable'))
})
test('normal transition during completed snapshot is a guard failure, never a claimed Playwright exception', async () => {
  const f = fixture()
  await assert.rejects(discoverLinkedIn(f.page, ['backend'], { debugOptions: f.options, snapshot: async () => {
    f.events.get('framenavigated')(f.frame)
    return []
  } }), error => {
    assert.equal(error.code, 'NAVIGATION_EPOCH_CHANGED')
    assert.equal(error.diagnostic.reason, 'navigation_epoch_changed')
    assert.equal(error.diagnostic.origin, 'navigation_guard')
    return true
  })
  const failures = f.records.filter(record => record.event === 'failure')
  assert.equal(failures.length, 2)
  assert.ok(failures.every(record => record.origin === 'navigation_guard' && record.operation === 'navigation_epoch_comparison'))
  assert.equal(f.events.size, 0)
})
test('a real readiness operation error identifies its exact API before any guard runs', async () => {
  const f = fixture()
  f.page.waitForFunction = async () => { throw new Error('Execution context was destroyed') }
  await assert.rejects(discoverLinkedIn(f.page, ['backend'], { debugOptions: f.options }), error => {
    assert.equal(error.diagnostic.origin, 'playwright_operation')
    assert.equal(error.diagnostic.operation, 'page.waitForFunction(job_readiness)')
    assert.equal(error.diagnostic.reason, 'context_destroyed')
    return true
  })
  assert.equal(f.events.size, 0)
})
test('restriction stops without retry; original Playwright exception is retained when access recheck detects login', async () => {
  const f = fixture(); let calls = 0
  f.page.waitForFunction = async () => { calls++; f.page.address = 'https://www.linkedin.com/authwall?token=PRIVATE'; throw new Error('Execution context was destroyed') }
  await assert.rejects(discoverLinkedIn(f.page, ['backend'], { debugOptions: f.options }), error => error.reason === 'login_wall')
  assert.equal(calls, 1)
  const failure = f.records.find(record => record.event === 'failure')
  assert.equal(failure.origin, 'access_guard')
  assert.equal(failure.original.origin, 'playwright_operation')
  assert.equal(failure.original.operation, 'page.waitForFunction(job_readiness)')
  assert.ok(!JSON.stringify(f.records).includes('PRIVATE'))
})
test('page-state restriction observed by diagnostics also stops without retry', async () => {
  const f = fixture(); let calls = 0
  await assert.rejects(discoverLinkedIn(f.page, ['backend'], { debugOptions: f.options, snapshot: async () => {
    calls++; f.page.body = 'CAPTCHA verify you are human'; return []
  } }), error => error.code === 'SOURCE_RESTRICTED')
  assert.equal(calls, 1)
  assert.ok(f.records.some(record => record.event === 'page_state' && record.captcha))
})
test('logger sink errors do not abort operations or event cleanup', async () => {
  const f = fixture(), debug = createLinkedInDebug(f.page, { ...f.options, emit: () => { throw new Error('Disk full') } })
  assert.equal(await debug.operation('operation', async () => 1), 1)
  await debug.close()
  assert.equal(f.events.size, 0)
})
test('one-search CLI validates opt-in and arguments before loading browser services', async () => {
  for (const [args, env] of [[['backend'], {}], [[], { LINKEDIN_DEBUG: 'true' }], [['a', 'b'], { LINKEDIN_DEBUG: 'true' }]]) {
    await assert.rejects(runDiagnostic(args, env, () => assert.fail('Must validate before loading browser')))
  }
  assert.equal(diagnosticKeyword([' backend '], { LINKEDIN_DEBUG: 'true' }), 'backend')
  let calls = 0
  const result = await runDiagnostic(['backend'], { LINKEDIN_DEBUG: 'true' }, async () => ({ run: async keyword => { calls++; assert.equal(keyword, 'backend'); return [{ title: 'Private job title must not be printed' }] } }))
  assert.equal(calls, 1); assert.equal(result.stored, 0); assert.equal(result.discovered, 1)
  assert.ok(!JSON.stringify(result).includes('Private'))
})
test('diagnostic CLI has no database, model, login or scoring dependencies', () => {
  const source = readFileSync(new URL('../src/scripts/linkedinDebug.js', import.meta.url), 'utf8')
  assert.ok(!/db\/client|huntAgent|matchAgent|dotenv|linkedInLogin|embeddings/.test(source))
  assert.equal(failureOrigin({ code: 'NAVIGATION_EPOCH_CHANGED' }), 'navigation_guard')
})
