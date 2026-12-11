import test from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createApp } from '../src/app.js'
import { startServer } from '../src/index.js'
import { accessToken, credentials } from '../src/services/auth.js'
import { createLlmService } from '../src/services/llm.js'
import { runtimeConfig } from '../src/config/runtime.js'
import { rateLimit } from '../src/middleware/security.js'
import { createResumeService } from '../src/services/resume.js'
import { readFileSync } from 'node:fs'

const secret = 'offline-foundation-test-secret-at-least-32-bytes'
const alice = 'u_1700000000000_alice', bob = 'u_1700000000000_bob'
const password = 'offline-password-example'
const hash = await bcrypt.hash(password, 4)
function fixture() {
  const users = [{ id: alice, email: 'alice@example.invalid', name: 'Alice', password: hash },
    { id: bob, email: 'bob@example.invalid', name: 'Bob', password: hash }]
  const jobs = [{ id: 'a', userId: alice, title: 'Developer', company: 'Example', description: 'Example text', url: 'https://example.invalid/job', createdAt: new Date() },
    { id: 'b', userId: bob, title: 'Other user job', company: 'Other', description: 'Private to Bob', createdAt: new Date() }]
  const reads = [], writes = []
  const prisma = { user: {
    findUnique: async ({ where }) => users.find(user => where.id ? user.id === where.id : user.email === where.email) || null,
    create: async ({ data }) => { if (users.some(user => user.email === data.email)) { const error = new Error('Sensitive database detail'); error.code = 'P2002'; throw error } users.push(data); writes.push(data); return data },
  }, job: {
    findMany: async query => { reads.push(query); return jobs.filter(job => job.userId === query.where.userId).map(job => Object.fromEntries(Object.keys(query.select).map(key => [key, job[key]]))) },
    count: async query => { reads.push(query); return jobs.filter(job => job.userId === query.where.userId).length },
    findFirst: async query => jobs.find(job => job.id === query.where.id && job.userId === query.where.userId) || null,
  }, resume: { findFirst: async query => { assert.equal(query.where.userId, alice); return null } }, $disconnect: async () => {} }
  return { prisma, users, jobs, reads, writes, env: { JWT_SECRET: secret, FRONTEND_URL: 'http://localhost:5173', DATABASE_URL: 'postgresql://offline.invalid/test', PORT: '0' },
    pool: { end: async () => {}, query: () => assert.fail('Browsing must not query embeddings') },
    getDBHealth: async () => ({ db: 'up', vector: 'ready' }) }
}
async function serve(t, options = {}) {
  const f = fixture(), app = createApp({ ...f, ...options })
  const server = await new Promise(resolve => { const http = app.listen(0, '127.0.0.1', () => resolve(http)) })
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  const request = (url, { token = accessToken(alice, secret), ...opts } = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, {
    ...opts, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers } })
  return { ...f, request }
}
test('production bootstrap starts and closes with no Groq, model, browser, Redis or Gmail', async () => {
  const f = fixture(); let initialized = 0, closed = 0, connected = 0
  const { server, close } = await startServer({ env: { ...f.env, JWT_SECRET: 'A9vK2qR7mX4pL8sN6cT3wY5hB1dF0zJu', NODE_ENV: 'production', DATABASE_URL:'postgresql://synthetic:fixture@localhost/test?connection_limit=3&pool_timeout=5', DB_ALLOW_INSECURE_LOCAL:'true' }, loadDatabase: async () => ({ ...f,
    default: { end: async () => { closed++ } }, prisma: { ...f.prisma, $connect: async () => { connected++ }, $disconnect: async () => { closed++ } }, assertProductionSchema: async () => {}, initDB: async () => { initialized++ } }) })
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/health`)
    assert.equal(response.status, 200); assert.equal(initialized, 1); assert.equal(connected, 1)
  } finally { server.closeAllConnections(); await close() }
  assert.equal(closed, 2)
})
test('configuration rejects short or placeholder secrets, invalid proxy and origin settings', () => {
  for (const env of [{ JWT_SECRET: 'short' }, { JWT_SECRET: secret, TRUST_PROXY: 'true' }, { JWT_SECRET: secret, FRONTEND_URL: 'https://example.invalid/path' },
    { JWT_SECRET: secret, NODE_ENV: 'production', FRONTEND_URL: 'http://example.invalid' }]) assert.throws(() => runtimeConfig(env))
  assert.doesNotThrow(() => runtimeConfig({ JWT_SECRET: secret }))
})
test('registration enforces types, 12-character/72-byte passwords and rejects mass assignment', () => {
  for (const input of [{ email: [], password }, { email: 'bad', password }, { email: 'ok@example.invalid', password: 'short' },
    { email: 'ok@example.invalid', password: 'x'.repeat(73) }, { email: 'ok@example.invalid', password, userId: bob }]) assert.throws(() => credentials(input, true))
  assert.equal(credentials({ email: '  OK@example.invalid ', password }, true).email, 'ok@example.invalid')
})
test('registration returns identical non-enumerating responses and bcrypt hashes', async t => {
  const f = await serve(t)
  const request = body => f.request('/auth/register', { token: null, method: 'POST', body: JSON.stringify(body) })
  const fresh = await request({ email: 'new@example.invalid', password }), duplicate = await request({ email: 'alice@example.invalid', password })
  assert.equal(fresh.status, 202); assert.equal(duplicate.status, 202)
  assert.deepEqual(await fresh.json(), await duplicate.json())
  assert.notEqual(f.writes[0].password, password); assert.equal(bcrypt.getRounds(f.writes[0].password), 12)
  assert.ok(await bcrypt.compare(password, f.writes[0].password))
})
test('login returns expiring purpose-bound JWT; invalid credentials do not enumerate', async t => {
  const f = await serve(t)
  const login = (email, pass) => f.request('/auth/login', { token: null, method: 'POST', body: JSON.stringify({ email, password: pass }) })
  const response = await login('alice@example.invalid', password)
  assert.equal(response.status, 200)
  const data = await response.json(), payload = jwt.verify(data.token, secret, { audience: 'ghostapply-api', issuer: 'ghostapply-v3' })
  assert.equal(payload.exp - payload.iat, 3600); assert.equal(payload.sub, alice)
  assert.ok(!('password' in data.user)); assert.ok(!('securityAnswer' in data.user))
  const wrong = await login('alice@example.invalid', 'wrong'), missing = await login('absent@example.invalid', 'wrong')
  assert.equal(wrong.status, 401); assert.equal(missing.status, 401); assert.deepEqual(await wrong.json(), await missing.json())
})
test('JWT rejects missing, wrong issuer/audience/algorithm, expired and deleted-user tokens', async t => {
  const f = await serve(t)
  const invalid = [null, 'invalid', jwt.sign({ userId: alice }, secret),
    jwt.sign({ userId: alice }, secret, { algorithm: 'HS384', issuer: 'ghostapply-v3', audience: 'ghostapply-api' }),
    jwt.sign({ userId: alice }, secret, { expiresIn: -1, issuer: 'ghostapply-v3', audience: 'ghostapply-api' }), accessToken('deleted', secret)]
  for (const token of invalid) assert.equal((await f.request('/api/jobs', { token })).status, 401)
})
test('job browsing without resume, embeddings or AI remains tenant-scoped', async t => {
  const f = await serve(t)
  const response = await f.request('/api/jobs')
  assert.equal(response.status, 200)
  const data = await response.json(); assert.deepEqual(data.jobs.map(job => job.id), ['a'])
  assert.ok(f.reads.every(query => query.where.userId === alice))
  assert.equal((await f.request('/api/jobs/b')).status, 404)
  const own = await f.request('/api/jobs/b', { token: accessToken(bob, secret) }); assert.equal(own.status, 200)
})
test('pagination and filters validate input, cap query size and use first-discovery IST bounds', async t => {
  const f = await serve(t)
  for (const query of ['limit=999', 'page=-1', 'today=maybe', 'q[x]=bad', 'unknown=true']) assert.equal((await f.request(`/api/jobs?${query}`)).status, 400)
  assert.equal((await f.request('/api/jobs?today=true&q=Developer&location=India&source=greenhouse')).status, 200)
  const where = f.reads[0].where
  assert.equal(where.userId, alice); assert.equal(where.source, 'greenhouse')
  assert.equal(where.createdAt.lt - where.createdAt.gte, 86400000); assert.equal(where.createdAt.gte.getUTCHours(), 18); assert.equal(where.createdAt.gte.getUTCMinutes(), 30)
})
test('all removed routes and recovery variants are inaccessible, with no writes', async t => {
  const f = await serve(t)
  for (const [method, path] of [['POST','/auth/forgot-password/direct-reset'],['POST','/auth/forgot-password/reset'],['POST','/auth/forgot-password/verify-email'],
    ['GET','/auth/security-questions'],['GET','/auth/gmail'],['GET','/auth/gmail/callback'],['PATCH','/auth/onboard'],
    ['POST','/api/jobs/pipeline/run'],['GET','/api/jobs/pipeline/status'],['POST','/api/jobs/hunt'],['POST','/api/jobs/match'],
    ['POST','/api/jobs/startup-hunt'],['GET','/api/jobs/startup-hunt/status'],['POST','/api/jobs/import/linkedin'],
    ['POST','/api/outreach/send'],['POST','/api/outreach/linkedin/login'],['POST','/api/schedules'],['GET','/api/schedules'],['POST','/api/jobs/resume/upload']]) {
    assert.equal((await f.request(path, { method })).status, 404, path)
  }
  assert.equal(f.writes.length, 0)
})
test('authentication rate limit is enforced despite forged forwarded addresses', async t => {
  const f = await serve(t, { authLimits: { maximum: 2 } })
  for (let n = 0; n < 3; n++) {
    const response = await f.request('/auth/login', { token: null, method: 'POST', headers: { 'X-Forwarded-For': `192.0.2.${n}` }, body: JSON.stringify({ email: 'missing@example.invalid', password: 'wrong' }) })
    assert.equal(response.status, n < 2 ? 401 : 429)
    if (n === 2) { assert.ok(response.headers.get('Retry-After')); assert.equal((await response.json()).error.code, 'RATE_LIMITED') }
  }
})
test('bounded rate limiter expires buckets and fails closed at capacity', () => {
  let time = 0, status
  const limit = rateLimit({ maximum: 1, capacity: 1, windowMs: 10, now: () => time })
  const call = ip => { status = null; limit({ ip }, { set() {} }, error => { status = error?.status || 200 }); return status }
  assert.equal(call('a'), 200); assert.equal(call('a'), 429); assert.equal(call('b'), 503)
  time = 10; assert.equal(call('b'), 200)
})
test('CORS, headers, malformed JSON and database errors have safe contracts', async t => {
  const f = await serve(t)
  const denied = await f.request('/api/jobs', { headers: { Origin: 'https://evil.invalid' } }); assert.equal(denied.status, 403)
  const ok = await f.request('/api/jobs', { headers: { Origin: 'http://localhost:5173' } })
  assert.equal(ok.headers.get('X-Content-Type-Options'), 'nosniff'); assert.equal(ok.headers.get('X-Frame-Options'), 'DENY')
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173'); assert.equal(ok.headers.get('X-Powered-By'), null)
  assert.equal(ok.headers.get('Access-Control-Expose-Headers'), 'Retry-After')
  assert.equal((await f.request('/auth/login', { method: 'POST', body: '{' })).status, 400)
  f.prisma.job.findMany = async () => { throw new Error('Sensitive database credentials must not escape') }
  const failed = await f.request('/api/jobs'); assert.equal(failed.status, 500); assert.ok(!(await failed.text()).includes('Sensitive'))
})
test('optional profile service returns structured 503 when no Groq key is configured', async t => {
  const f = await serve(t, { resumeService: { owned: async () => ({ content: 'Offline private resume fixture' }) } })
  const result = await f.request('/api/resumes/profile', { method: 'POST' })
  assert.equal(result.status, 503); assert.equal((await result.json()).error.code, 'AI_UNAVAILABLE')
})
test('LLM initialization is lazy/shared and provider failures/invalid JSON do not fabricate results', async () => {
  let loads = 0
  const unavailable = createLlmService({ environment: {}, load: () => assert.fail('No provider load') })
  await assert.rejects(unavailable.getClient(), error => error.status === 503)
  const client = { chat: { completions: { create: async () => { throw new Error('Private provider details') } } } }
  const service = createLlmService({ environment: { GROQ_API_KEY: 'offline-placeholder' }, load: async () => { loads++; return { default: class { constructor() { return client } } } } })
  assert.equal(loads, 0); await Promise.all([service.getClient(), service.getClient()]); assert.equal(loads, 1)
  await assert.rejects(service.profile('private text'), error => error.status === 503 && !error.message.includes('Private'))
  client.chat.completions.create = async () => ({ choices: [{ message: { content: '{}' } }] })
  await assert.rejects(service.profile('text'), error => error.code === 'AI_INVALID_OUTPUT')
})
test('resume embedding failures and concurrent content changes are explicit; writes are owner/version scoped', async () => {
  const calls = [], resume = { id: 'resume-a', content: 'Text', updatedAt: new Date() }
  const make = (generate, rowCount = 1) => createResumeService({ prisma: { resume: { findFirst: async query => { assert.equal(query.where.userId, alice); return resume } } },
    pool: { query: async (sql, args) => { calls.push({ sql, args }); return { rowCount } } }, embed: generate })
  await assert.rejects(make(async () => { throw new Error('offline inference failure') }).embed(alice), error => error.status === 503)
  await assert.rejects(make(async () => Array(384).fill(1), 0).embed(alice), error => error.status === 503)
  await make(async () => Array(384).fill(1)).embed(alice)
  assert.ok(calls.every(call => call.sql.includes('userid =') && call.sql.includes('updatedat =') && call.args.includes(alice)))
})
test('active HTTP import graph has no database initialization, browser, outreach or eager inference import', () => {
  const visited = new Set()
  function inspect(url) {
    if (visited.has(url.href)) return
    visited.add(url.href)
    const source = readFileSync(url, 'utf8')
    for (const match of source.matchAll(/^import .*?from ['"]([^'"]+)['"]/gm)) {
      assert.ok(!/playwright|googleapis|node-cron|bull|agents\/|mcp\/|db\/client|@huggingface\/transformers|groq-sdk/.test(match[1]), match[1])
      if (match[1].startsWith('.')) inspect(new URL(match[1], url))
    }
  }
  inspect(new URL('../src/app.js', import.meta.url))
})


test('resume text storage is transactional and does not initialize embeddings or Groq', async () => {
  const order = [], file = new URL('./pdfUpload.test.js', import.meta.url)
  const service = createResumeService({ prisma: { $transaction: async fn => fn({ resume: { upsert: async query => {
    order.push('content'); assert.equal(query.where.userId, alice); assert.equal(query.create.content, 'Resume text');
    return { id: 'saved' }
  } }, $executeRaw: async (sql, ...values) => { order.push('invalidate'); assert.ok(values.includes(alice)); assert.ok(sql.join('').includes('embedding = NULL')) } }) },
    parse: async () => ({ text: ' Resume   text ' }), embed: () => assert.fail('Upload must not embed') })
  const result = await service.process(file, alice)
  assert.deepEqual(order, ['content', 'invalidate']); assert.equal(result.embeddingReady, false); assert.equal(result.resumeSaved, true)
})
