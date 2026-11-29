import test from 'node:test'
import assert from 'node:assert/strict'
import { runMatching } from '../src/utils/matchingRun.js'
import { calibrateScore } from '../src/utils/matchScoring.js'
const userId = 'u_1700000000000_abc123'
const vector = () => Array(384).fill(0.5)
function fixture({ count = 1, resumeMissing = false, resumeVector = vector(), jobVector = vector(), foreign = false } = {}) {
  const writes = [], logs = []
  let generated = 0
  const jobs = Array.from({ length: count }, (_, i) => ({ id: `job-${i}`, userId: foreign ? 'u_1700000000000_other' : userId,
    title: `Software engineer ${i}`, company: `Company ${i}`, description: 'Backend Node.js APIs and PostgreSQL software engineering role', status: 'PENDING' }))
  const dependencies = {
    prisma: {
      user: { findUnique: async query => { assert.equal(query.where.id, userId); return { id: userId } } },
      resume: { findFirst: async query => { assert.equal(query.where.userId, userId); return resumeMissing ? null : { id: 'resume-1', userId, content: 'PRIVATE_RESUME_CONTENT' } } },
      job: { count: async query => { assert.equal(query.where.userId, userId); return jobs.length },
        findMany: async query => { assert.equal(query.where.userId, userId); assert.equal(query.take, 50); return jobs.slice(0, query.take) },
        update: async query => { assert.equal(query.where.userId, userId); writes.push(query); return query.data } },
    },
    pool: { query: async (sql, values) => { assert.ok(sql.includes('userid = $2')); assert.equal(values[1], userId); return { rows: [{ embedding: sql.includes('FROM resumes') ? resumeVector : jobVector }] } } },
    generateEmbedding: async () => { generated++; return vector() },
    saveResumeEmbedding: async (id, value, owner) => assert.equal(owner, userId),
    saveJobEmbedding: async (id, value, owner) => assert.equal(owner, userId),
    analyze: async (text, job, onRequest) => { onRequest(); return { score: 80, matchedSkills: [], missingSkills: [], reason: 'Fit', talkingPoint: '' } },
    sleep: async () => {}, logger: { log: line => logs.push(line) },
  }
  return { dependencies, writes, logs, jobs, generated: () => generated }
}
test('existing pending jobs are considered alongside fresh IDs', async () => {
  const f = fixture({ count: 2 })
  const result = await runMatching(userId, { freshJobIds: ['job-0'] }, f.dependencies)
  assert.equal(result.existingJobsConsidered, 1)
  assert.equal(result.jobsScored, 2)
  assert.equal(result.top10.length, 2)
  assert.ok(!f.logs.join('').includes('PRIVATE_RESUME_CONTENT'))
})
test('cross-user rows never get scored or updated', async () => {
  const f = fixture({ foreign: true })
  await assert.rejects(runMatching(userId, {}, f.dependencies), /ownership/)
  assert.equal(f.writes.length, 0)
})
test('missing resume fails explicitly', async () => {
  const f = fixture({ resumeMissing: true })
  await assert.rejects(runMatching(userId, {}, f.dependencies), /No resume/)
})
test('missing resume and job embeddings are repaired first', async () => {
  const f = fixture({ resumeVector: null, jobVector: null })
  assert.equal((await runMatching(userId, {}, f.dependencies)).embeddingsRepaired, 2)
  assert.equal(f.generated(), 2)
})
test('resume repair failure stops scoring', async () => {
  const f = fixture({ resumeVector: null })
  f.dependencies.generateEmbedding = async () => { throw new Error('offline') }
  await assert.rejects(runMatching(userId, {}, f.dependencies), /Resume embedding unavailable/)
  assert.equal(f.writes.length, 0)
})
test('job embedding failures remain pending and fail the run visibly', async () => {
  const f = fixture({ jobVector: null })
  f.dependencies.generateEmbedding = async () => { throw new Error('offline') }
  await assert.rejects(runMatching(userId, {}, f.dependencies), error => error.summary.scoringFailures === 1 && error.summary.failures[0].reason === 'embedding_unavailable')
  assert.equal(f.writes.length, 0)
})
test('Groq failure uses the calibrated real vector score', async () => {
  const f = fixture()
  f.dependencies.analyze = async () => { throw new Error('provider unavailable') }
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.vectorOnlyFallbacks, 1)
  assert.equal(result.scoringFailures, 0)
  assert.equal(result.top10[0].scoringMethod, 'vector_only')
  assert.equal(result.top10[0].finalScore, calibrateScore(100, 100, f.jobs[0]).finalScore)
})
test('rate limiting stops further Groq requests for the run', async () => {
  const f = fixture({ count: 3 })
  f.dependencies.analyze = async (text, job, onRequest) => { onRequest(); const error = new Error('rate limited'); error.status = 429; throw error }
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.llmRequests, 1)
  assert.equal(result.llmAnalyses, 1)
  assert.equal(result.vectorOnlyFallbacks, 3)
})
test('50-job limit bounds Groq requests at 100 and summary at top ten', async () => {
  const f = fixture({ count: 60 })
  f.dependencies.analyze = async (text, job, onRequest) => { onRequest(); onRequest(); return { score: 80 } }
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.jobsConsidered, 50)
  assert.equal(result.llmRequests, 100)
  assert.equal(result.top10.length, 10)
})
test('database failures cannot be reported as a successful match run', async () => {
  const f = fixture()
  f.dependencies.prisma.job.update = async () => { throw new Error('private connection string') }
  await assert.rejects(runMatching(userId, {}, f.dependencies), error => error.summary.status === 'failed' && !error.message.includes('private'))
})

test('null structured analysis falls back without fabricated scores', async () => {
  const f = fixture()
  f.dependencies.analyze = async () => null
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.vectorOnlyFallbacks, 1)
  assert.equal(result.top10[0].finalScore, calibrateScore(100, 100, f.jobs[0]).finalScore)
})
test('role prefilter avoids embeddings and LLM calls without inventing a score', async () => {
  const f = fixture()
  f.jobs[0].title = 'Senior software engineer'
  f.dependencies.analyze = () => assert.fail('Role prefilter must run first')
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.jobsScored, 0)
  assert.equal(f.writes[0].data.fitScore, null)
})
test('invalid IDs fail before any database query', async () => {
  await assert.rejects(runMatching('invalid', {}, {}), /valid user ID/)
})
test('combined pipeline scores existing jobs after both real source boundaries fail', async () => {
  const { runSources } = await import('../src/utils/sourceRun.js')
  const { executePipeline } = await import('../src/utils/pipelineRun.js')
  const f = fixture({ count: 2 })
  const sources = await runSources({ indeed: async () => { throw new Error('failed') }, linkedin: async () => { throw new Error('failed') } })
  const result = await executePipeline(userId, { hunt: async () => ({ sources: sources.sources, total: 0, saved: 0 }),
    match: (id, options) => runMatching(id, options, f.dependencies), checkReplies: async () => ({}), logger: { log() {} } })
  assert.equal(result.matching.jobsScored, 2)
  assert.equal(result.matching.existingJobsConsidered, 2)
  assert.equal(result.status, 'degraded')
})

test('low vector prefilter preserves the measured score and avoids Groq', async () => {
  const resumeVector = Array(384).fill(0), jobVector = Array(384).fill(0)
  resumeVector[0] = 1
  jobVector[0] = 0.2
  jobVector[1] = Math.sqrt(0.96)
  const f = fixture({ resumeVector, jobVector })
  f.dependencies.analyze = () => assert.fail('Low-vector jobs must avoid Groq')
  const result = await runMatching(userId, {}, f.dependencies)
  assert.equal(result.jobsScored, 1)
  assert.equal(result.top10[0].finalScore, 20)
  assert.equal(result.top10[0].scoringMethod, 'vector_prefilter')
})
