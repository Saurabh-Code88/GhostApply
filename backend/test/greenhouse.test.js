import test from 'node:test'
import assert from 'node:assert/strict'
import { createGreenhouse } from '../src/services/greenhouse.js'
import { normalizeJob, htmlToText, classifyExperience, classifyLocation, classifyRole } from '../src/utils/jobDocument.js'
import { indiaDayBounds } from '../src/utils/jobDates.js'
import { createIngestionService } from '../src/services/ingestion.js'
import { createIngestionStore } from '../src/db/ingestion.js'
import { greenhouseBoards } from '../src/config/greenhouse.js'
import { createApp } from '../src/app.js'
import { accessToken } from '../src/services/auth.js'

const company = { name: 'Offline company', token: 'offline' }
const raw = (id = 1, extra = {}) => ({ id, title: 'Software Engineer', content: '<h2>Responsibilities</h2><p>Build software &amp; tools</p>', location: { name: 'Bengaluru, India' }, absolute_url: `https://example.invalid/jobs/${id}`, updated_at: '2026-11-01T10:00:00Z', ...extra })
const response = jobs => Response.json({ jobs })
const logger = { log() {} }
const result = jobs => [{ company: company.name, token: company.token, status: jobs.length ? 'success' : 'empty', retrieved: jobs.length, invalid: 0, jobs }]

test('normalizes complete structured HTML, encoded markup, Unicode and ignores executable content', () => {
  const text = htmlToText('&lt;h2&gt;Requirements&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;C++ &amp;amp; SQL&lt;/li&gt;&lt;/ul&gt;<script>secret()</script><style>hidden</style><p>Benefits &#8377; &copy;</p>')
  assert.match(text, /Requirements\n/); assert.match(text, /- C\+\+ & SQL/); assert.match(text, /\u20b9 \u00a9/); assert.ok(!/secret|hidden|<li>/.test(text))
  assert.equal(htmlToText('&lt;p&gt;C++ &amp;lt;vector&amp;gt; &amp;amp; Rust&lt;/p&gt;'), 'C++ <vector> & Rust')
  assert.equal(normalizeJob(raw(1, { content: '<p>' + 'full document '.repeat(2000) + '</p>' }), company).description.length, 27999)
})
test('provider normalization preserves identity, metadata, source URL and explicit timestamps', () => {
  const job = normalizeJob(raw(5, { first_published: '2026-10-01T00:00:00Z', metadata: [{ name: 'Employment Type', value: 'Full-time' }], departments: [{ name: 'Engineering' }], absolute_url: 'https://example.invalid/jobs/5?gh_jid=5&utm_source=tracking#fragment' }), company)
  assert.equal(job.providerJobId, '5'); assert.equal(job.source, 'greenhouse'); assert.equal(job.boardToken, 'offline'); assert.equal(job.department, 'Engineering')
  assert.equal(job.employmentType, 'full_time'); assert.equal(job.url, 'https://example.invalid/jobs/5?gh_jid=5'); assert.equal(job.postedAt.toISOString(), '2026-10-01T00:00:00.000Z')
  assert.equal(normalizeJob(raw(), company).postedAt, null); assert.equal(job.documentHash.length, 64)
})
test('malformed jobs, unsafe URLs, empty descriptions and invalid IDs are rejected independently', async () => {
  for (const data of [raw(-1), raw(1, { title: null }), raw(1, { absolute_url: 'javascript:bad' }), raw(1, { content: '<script>bad</script>' })]) assert.throws(() => normalizeJob(data, company))
  const boards = await createGreenhouse({ request: async () => response([raw(), raw(-1), null]) }).retrieve([company])
  assert.equal(boards[0].jobs.length, 1); assert.equal(boards[0].invalid, 2)
})
test('job classification preserves ambiguity and broad software disciplines without AI', () => {
  for (const [title, expected] of [['Backend Engineer','backend'],['Front-End Engineer','frontend'],['Fullstack Engineer','full_stack'],['ML Engineer','ai_ml'],['Data Engineer','data'],['DevOps Engineer','devops'],['SDET','qa'],['Software Engineering Intern','software']]) assert.equal(classifyRole(title), expected)
  assert.equal(classifyRole('Account Executive'), 'unknown')
  for (const [title, expected] of [['Senior Engineer','senior'],['Software Intern','internship'],['Graduate Developer','entry_level'],['Junior Developer','junior'],['Software Engineer','unknown']]) assert.equal(classifyExperience(title), expected)
  assert.equal(classifyExperience('Engineer', 'Requires 3-5 years of experience'), 'experienced')
  assert.equal(classifyExperience('Engineer', 'Requires 7+ years experience'), 'senior')
  assert.equal(normalizeJob(raw(1, { title: 'Account Executive' }), company).relevant, false)
})
test('location relevance keeps uncertain remote jobs but excludes explicit foreign-only locations', () => {
  assert.equal(classifyLocation('Bangalore'), 'india'); assert.equal(classifyLocation('Remote worldwide'), 'unknown')
  assert.equal(classifyLocation('Remote - United States'), 'other'); assert.equal(classifyLocation('Remote - Germany'), 'other'); assert.equal(classifyLocation('Hybrid'), 'unknown'); assert.equal(classifyLocation('Remote'), 'unknown')
  assert.equal(classifyLocation('Remote', 'This remote role is open to India applicants.'), 'india_remote')
  assert.equal(normalizeJob(raw(1, { location: { name: 'New York' } }), company).relevant, false)
  assert.equal(normalizeJob(raw(1, { location: { name: 'Remote' } }), company).relevant, true)
  assert.equal(normalizeJob(raw(1, { location: { name: 'Hybrid' }, offices: [{name:'India office',location:'Bengaluru, India'}] }),company).locationEligibility,'india')
  assert.equal(normalizeJob(raw(1, { location: { name: 'Hybrid' }, offices: [{name:'Foreign office',location:'London, UK'}] }),company).relevant,false)
})
test('invalid top-level responses, HTML content types and unsuccessful statuses fail safely', async () => {
  for (const request of [async () => Response.json({ message: 'not jobs' }), async () => new Response('<html>bad</html>'), async () => new Response('private upstream body', { status: 500 })]) {
    const [board] = await createGreenhouse({ request }).retrieve([company]); assert.equal(board.status, 'failed'); assert.ok(!JSON.stringify(board).includes('private upstream'))
  }
})
test('timeouts abort requests, do not retry indefinitely, and preserve other company results', async () => {
  let calls = 0
  const service = createGreenhouse({ timeoutMs: 10, request: async (url, { signal }) => {
    calls++; if (url.includes('/offline/')) return response([raw()])
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Private network data')), { once: true }))
  } })
  const boards = await service.retrieve([company, { name: 'Timeout', token: 'timeout' }])
  assert.equal(boards[0].jobs.length, 1); assert.equal(boards[1].error.code, 'TIMEOUT'); assert.equal(calls, 2)
})
test('actual provider requests have a shared maximum concurrency of three', async () => {
  let active = 0, maximum = 0
  const provider = createGreenhouse({ request: async () => { active++; maximum = Math.max(maximum, active); await new Promise(resolve => setTimeout(resolve, 4)); active--; return response([]) } })
  await Promise.all([provider.retrieve(Array(8).fill(company)), provider.retrieve(Array(8).fill(company))])
  assert.equal(maximum, 3)
})
test('provider Retry-After prevents new requests until cooldown, with no immediate retry', async () => {
  let calls = 0, time = 1000, blocked = 0
  const service = createGreenhouse({ now: () => time, cooldown: { get: () => blocked, set: x => { blocked = x } }, request: async () => { calls++; return new Response('', { status: 429, headers: { 'retry-after': '120' } }) } })
  assert.equal((await service.retrieve([company]))[0].error.code, 'RATE_LIMITED'); assert.equal(blocked, 121000)
  await service.retrieve([company]); assert.equal(calls, 1); time = 122000; await service.retrieve([company]); assert.equal(calls, 2)
})
test('response bodies and provider token paths are bounded', async () => {
  const service = createGreenhouse({ request: async () => new Response('', { headers: { 'content-type': 'application/json', 'content-length': '999999999' } }) })
  assert.equal((await service.retrieve([company]))[0].error.code, 'TOO_LARGE')
  await assert.rejects(service.board({ token: '../private' }))
})
function memoryStore() {
  const rows = [], receipts = new Map(), scopes = []
  return { rows, receipts, scopes, async withOwner(user, work) {
    scopes.push(user)
    return work({ save: async (job, at) => {
      const old = rows.find(row => row.user === user && row.providerJobId === job.providerJobId && row.boardToken === job.boardToken)
      if (old) { const changed = old.documentHash !== job.documentHash; Object.assign(old, job, { lastFetchedAt: at, embeddingStale: old.embeddingStale || changed }); return changed ? 'updated' : 'duplicate' }
      rows.push({ ...job, user, id: rows.length + 1, createdAt: at, lastFetchedAt: at, embeddingStale: true }); return 'inserted'
    }, complete: async at => receipts.set(user, at) })
  } }
}
test('ingestion independently stores partial results, counts invalid records and does not need AI', async () => {
  const store = memoryStore(), good = result([normalizeJob(raw(), company)])[0]; good.invalid = 1
  const service = createIngestionService({ store, logger, retrieve: async () => [good, { company: 'Failed', token: 'failed', status: 'failed', retrieved: 0, invalid: 0, jobs: [], error: { code: 'TIMEOUT', message: 'Timed out' } }], boards: () => [] })
  const summary = await service.fetch('alice'); assert.equal(summary.status, 'partial'); assert.equal(summary.newJobsInserted, 1); assert.equal(summary.invalidRecords, 1); assert.equal(store.receipts.size, 1)
})
test('same-owner duplicates are skipped and different owners independently store a vacancy', async () => {
  const store = memoryStore(), job = normalizeJob(raw(), company)
  const service = createIngestionService({ store, logger, retrieve: async () => result([job, job]), boards: () => [] })
  assert.equal((await service.fetch('alice')).duplicatesSkipped, 1); assert.equal((await service.fetch('alice')).newJobsInserted, 0)
  assert.equal((await service.fetch('bob')).newJobsInserted, 1); assert.equal(store.rows.length, 2)
})
test('first discovery and identity survive refetch and changed documents mark vectors stale', async () => {
  const store = memoryStore(); let job = normalizeJob(raw(), company), tick = 0
  const service = createIngestionService({ store, logger, retrieve: async () => result([job]), boards: () => [], now: () => new Date(1700000000000 + tick++ * 1000) })
  await service.fetch('alice'); const first = store.rows[0].createdAt, id = store.rows[0].id; store.rows[0].embeddingStale = false
  await service.fetch('alice'); assert.equal(store.rows[0].embeddingStale, false)
  job = normalizeJob(raw(1, { content: '<p>Changed full description</p>' }), company)
  const summary = await service.fetch('alice'); assert.equal(summary.existingJobsUpdated, 1); assert.equal(store.rows[0].embeddingStale, true); assert.equal(store.rows[0].id, id); assert.equal(store.rows[0].createdAt, first)
})
test('empty successful boards record a successful fetch; all failures do not', async () => {
  const store = memoryStore()
  const empty = createIngestionService({ store, logger, retrieve: async () => result([]), boards: () => [] })
  assert.equal((await empty.fetch('alice')).status, 'success'); assert.ok(store.receipts.has('alice'))
  const failed = createIngestionService({ store, logger, retrieve: async () => [{ ...result([])[0], status: 'failed' }], boards: () => [] })
  assert.equal((await failed.fetch('bob')).status, 'failed'); assert.ok(!store.receipts.has('bob'))
})
test('same-user overlapping ingestion is rejected and the guard releases after failures', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve }), store = memoryStore()
  const service = createIngestionService({ store, logger, retrieve: async () => { await pending; return result([]) }, boards: () => [] })
  const first = service.fetch('alice'); await assert.rejects(service.fetch('alice'), error => error.status === 409); release(); await first
  await service.fetch('alice')
  const broken = createIngestionService({ store, logger, retrieve: async () => { throw new Error('offline') }, boards: () => [] })
  await assert.rejects(broken.fetch('alice')); await assert.rejects(broken.fetch('alice'), error => error.status !== 409)
})
test('database-level locks reject another instance and always release checked-out clients', async () => {
  let released = 0
  const store = createIngestionStore({ connect: async () => ({ query: async () => ({ rows: [{ locked: false }] }), release: () => { released++ } }) })
  await assert.rejects(store.withOwner('alice', () => assert.fail()), error => error.status === 409); assert.equal(released, 1)
})
test('database failures stay visible and never become successful fetch summaries', async () => {
  const service = createIngestionService({ logger, store: { withOwner: async (id, work) => work({ save: async () => { throw new Error('database down') } }) }, retrieve: async () => result([normalizeJob(raw(), company)]), boards: () => [] })
  await assert.rejects(service.fetch('alice'))
})
test('IST midnight boundaries span UTC dates and are half-open', () => {
  const before = indiaDayBounds(new Date('2026-11-30T18:29:59Z')), after = indiaDayBounds(new Date('2026-11-30T18:30:00Z'))
  assert.equal(before.gte.toISOString(), '2026-11-29T18:30:00.000Z'); assert.equal(after.gte.toISOString(), '2026-11-30T18:30:00.000Z'); assert.equal(after.lt - after.gte, 86400000)
})
test('watchlist overrides accept only known enabled public board tokens', () => {
  assert.ok(greenhouseBoards({}).length >= 10); assert.equal(greenhouseBoards({ GREENHOUSE_BOARDS: 'rubrik' }).length, 1)
  assert.throws(() => greenhouseBoards({ GREENHOUSE_BOARDS: 'https://private.invalid' }))
})
const secret = 'offline-greenhouse-api-secret-at-least-32-bytes'
async function api(t, options = {}) {
  const queries = [], owner = 'u_1700000000000_alice'
  const prisma = { user: { findUnique: async query => ({ id: query.where.id, email: 'offline@example.invalid', lastGreenhouseFetchAt: null }) },
    job: { count: async query => { queries.push(query); return 0 }, findMany: async query => { queries.push(query); return [] }, groupBy: async query => { queries.push(query); return [] } } }
  let calls = 0
  const app = createApp({ prisma, env: { JWT_SECRET: secret }, getDBHealth: async () => ({ db: 'up', vector: 'ready' }),
    ingestion: { fetch: async id => { assert.equal(id, owner); calls++; return { status: 'success', companies: [] } } }, ...options })
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  return { queries, calls: () => calls, request: (path, { token = accessToken(owner, secret), ...opts } = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { ...opts, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...opts.headers } }) }
}
test('fetch and dashboard reject unauthorized requests before any provider or DB writes', async t => {
  const f = await api(t)
  for (const path of ['/api/jobs/fetch','/api/jobs/stats']) assert.equal((await f.request(path, { token: null, method: path.endsWith('fetch') ? 'POST' : 'GET' })).status, 401)
  assert.equal(f.calls(), 0)
})
test('fetch API is owner-scoped, requires no AI and applies per-user rate limits', async t => {
  const f = await api(t, { fetchLimits: { maximum: 1 } })
  assert.equal((await f.request('/api/jobs/fetch', { method: 'POST' })).status, 200)
  assert.equal((await f.request('/api/jobs/fetch', { method: 'POST' })).status, 429); assert.equal(f.calls(), 1)
})
test('list metadata filters, pagination, source and statistics are owner-scoped', async t => {
  const f = await api(t)
  const res = await f.request('/api/jobs?source=greenhouse&today=true&roleCategory=backend&experienceLevel=junior&employmentType=full_time&page=2&limit=5&location=India&q=Engineer')
  assert.equal(res.status, 200); const body=await res.json(); assert.equal(body.todayTimezone, 'Asia/Kolkata')
  // Eligibility review now precedes pagination; preserve the requested filter
  // and returned-page assertions without requiring obsolete SQL pruning.
  const query = f.queries[0]; assert.equal(query.where.userId, 'u_1700000000000_alice'); assert.equal(body.appliedFilters.roleCategory, 'backend'); assert.equal((body.page-1)*body.limit, 5); assert.equal(body.limit, 5)
  assert.equal(query.take,1001);assert.equal(body.total,0);assert.deepEqual(body.jobs,[])
  assert.equal((await f.request('/api/jobs?experienceLevel=fake')).status, 400)
  const stats = await f.request('/api/jobs/stats'); assert.deepEqual(await stats.json(), { total: 0, today: 0, companies: 0, lastSuccessfulFetchAt: null, timezone: 'Asia/Kolkata' })
  assert.ok(f.queries.every(q => q.where.userId === 'u_1700000000000_alice'))
})

test('unfiltered legacy listing retains database pagination and owner scoping',async t=>{
 const f=await api(t),res=await f.request('/api/jobs?source=greenhouse&page=2&limit=5')
 assert.equal(res.status,200);assert.equal(f.queries[0].where.userId,'u_1700000000000_alice');assert.equal(f.queries[0].where.source,'greenhouse');assert.equal(f.queries[0].skip,5);assert.equal(f.queries[0].take,5)
})

test('storage failures preserve visible partial counts and prevent later writes', async () => {
  let writes = 0
  const service = createIngestionService({ logger, boards: () => [], retrieve: async () => result([normalizeJob(raw(1), company),normalizeJob(raw(2), company)]),
    store: { withOwner: async (owner, work) => work({ save: async () => { if (++writes === 2) throw new Error('Private database information'); return 'inserted' } }) } })
  await assert.rejects(service.fetch('alice'), error => { assert.equal(error.status,503);assert.equal(error.summary.newJobsInserted,1);assert.equal(error.summary.partialSuccess,true);assert.ok(!JSON.stringify(error.summary).includes('Private'));return true })
  assert.equal(writes,2)
})
test('SQL timestamps are bound as UTC strings and writes preserve vector bytes', async () => {
  const queries=[]
  const client={ query:async (sql,args)=>{queries.push({sql,args});return sql.includes('pg_try')?{rows:[{locked:true}]}:sql.startsWith('SELECT id FROM users')?{rowCount:1}:sql.includes('SELECT id, source')?{rows:[]}:{rows:[],rowCount:1}},release(){} }
  const store=createIngestionStore({connect:async()=>client}),at=new Date('2026-11-30T10:00:00Z')
  await store.withOwner('alice',async db=>{await db.save(normalizeJob(raw(),company),at);await db.complete(at)})
  const insert=queries.find(x=>x.sql.startsWith('INSERT INTO jobs'));assert.equal(insert.args.at(-1),'2026-11-30T10:00:00.000Z');assert.ok(!insert.args.some(value=>value instanceof Date))
  const receipt=queries.find(x=>x.sql.startsWith('UPDATE users'));assert.equal(receipt.args[0],'2026-11-30T10:00:00.000Z')
  assert.ok(!queries.some(x=>/embedding\s*=/.test(x.sql)))
})

test('fetch API exposes partial provider results and all-failed summaries without private data', async t => {
  let failed = false
  const f = await api(t,{ingestion:{fetch:async()=>({status:failed?'failed':'partial',partialSuccess:!failed,companies:[{token:'offline',status:'failed',error:{code:'TIMEOUT',message:'Public board request timed out'}}]})}})
  const partial=await f.request('/api/jobs/fetch',{method:'POST'});assert.equal(partial.status,200);assert.equal((await partial.json()).summary.status,'partial')
  failed=true
  const all=await f.request('/api/jobs/fetch',{method:'POST'});assert.equal(all.status,503);assert.equal((await all.json()).summary.status,'failed')
})
test('fetch API rejects client-controlled source URLs and watchlists', async t => {
  const f=await api(t)
  const response=await f.request('/api/jobs/fetch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://private.invalid'})})
  assert.equal(response.status,400);assert.equal(f.calls(),0)
})
