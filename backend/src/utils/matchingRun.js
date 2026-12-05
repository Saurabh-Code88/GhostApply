import {visibleJobWhere} from '../db/jobVisibility.js'
import { pipelineUserId } from './pipelineUser.js'
import { jobWhere } from './tenant.js'
import { validateEmbedding, cosineSimilarity, similarityToScore } from './embeddings.js'
import { analyzeRoleFit, calibrateScore, buildFitReason, buildJobEmbeddingText, parseEmbedding,
  MATCH_THRESHOLD, MIN_VECTOR_SCORE_FOR_ANALYSIS } from './matchScoring.js'

export const MAX_MATCH_JOBS = 50

function usableVector(value) {
  try {
    const vector = validateEmbedding(parseEmbedding(value))
    return vector.some(number => number !== 0) ? vector : null
  } catch { return null }
}

export async function runMatching(userId, options, { prisma, pool, generateEmbedding,
  saveResumeEmbedding, saveJobEmbedding, analyze, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), logger = console }) {
  pipelineUserId(userId)
  const summary = { status: 'running', pendingAvailable: 0, jobsConsidered: 0, existingJobsConsidered: 0,
    eligibleForMatching: 0, jobsScored: 0, vectorOnlyFallbacks: 0, scoringFailures: 0,
    llmFailures: 0, llmFailureReasons: {}, llmAnalyses: 0, llmRequests: 0, maxLlmRequests: MAX_MATCH_JOBS * 2,
    embeddingsRepaired: 0, matched: 0, skipped: 0, matchedJobIds: [], failures: [], top10: [] }
  const scored = []
  function finish(status) {
    summary.status = status
    summary.top10 = scored.sort((a, b) => b.finalScore - a.finalScore).slice(0, 10)
    logger.log(JSON.stringify({ event: 'matching_summary', ...summary }))
  }
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (!user || user.id !== userId) throw new Error('User does not exist')
    const resume = await prisma.resume.findFirst({ where: { userId } })
    if (!resume || resume.userId !== userId) throw new Error('No resume available for this user; upload a resume first')
    const { rows } = await pool.query('SELECT embedding FROM resumes WHERE id = $1 AND userid = $2', [resume.id, userId])
    let resumeVector = usableVector(rows[0]?.embedding)
    if (!resumeVector) {
      logger.log('Resume embedding missing or invalid; attempting repair')
      try {
        resumeVector = usableVector(await generateEmbedding(resume.content))
        if (!resumeVector) throw new Error('Invalid generated vector')
      } catch { throw new Error('Resume embedding unavailable; repair failed') }
      await saveResumeEmbedding(resume.id, resumeVector, userId)
      summary.embeddingsRepaired++
    }
    summary.pendingAvailable = await prisma.job.count({ where: { userId, status: 'PENDING',...visibleJobWhere } })
    const pending = await prisma.job.findMany({ where: { userId, status: 'PENDING',...visibleJobWhere },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MAX_MATCH_JOBS })
    const fresh = new Set(options.freshJobIds || options.jobIds || [])
    const seen = new Set()
    const jobs = pending.filter(job => {
      if (job.userId !== userId) throw new Error('Job ownership validation failed')
      const key = job.id
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    summary.jobsConsidered = jobs.length
    summary.existingJobsConsidered = jobs.filter(job => !fresh.has(job.id)).length
    let rateLimited = false
    for (const job of jobs) {
      const precheck = analyzeRoleFit(job)
      if (precheck.hardSkip || precheck.penalty >= 20) {
        await prisma.job.update({ where: jobWhere(userId, job.id), data: { status: 'SKIPPED', fitScore: null,
          fitReason: JSON.stringify({ reason: 'Skipped by role precheck before embedding/Groq', roleFit: precheck, scoringMethod: 'role_prefilter' }) } })
        summary.skipped++
        continue
      }
      const { rows: vectors } = await pool.query('SELECT embedding FROM jobs WHERE id = $1 AND userid = $2', [job.id, userId])
      let jobVector = usableVector(vectors[0]?.embedding)
      if (!jobVector) {
        const text = buildJobEmbeddingText(job)
        try {
          if (text.length < 30) throw new Error('Insufficient embedding text')
          jobVector = usableVector(await generateEmbedding(text))
          if (!jobVector) throw new Error('Invalid generated vector')
        } catch {
          summary.scoringFailures++
          summary.failures.push({ jobId: job.id, reason: 'embedding_unavailable' })
          continue
        }
        await saveJobEmbedding(job.id, jobVector, userId)
        summary.embeddingsRepaired++
      }
      summary.eligibleForMatching++
      const vectorScore = similarityToScore(cosineSimilarity(resumeVector, jobVector))
      let finalScore = vectorScore
      let method = 'vector_prefilter'
      let reason = { reason: 'Vector score is below the analysis floor', vectorScore, scoringMethod: method }
      if (vectorScore >= MIN_VECTOR_SCORE_FOR_ANALYSIS) {
        let analysis = { score: vectorScore, matchedSkills: [], missingSkills: [], talkingPoint: '' }
        let usedGroq = false
        if (!rateLimited) {
          summary.llmAnalyses++
          try {
            const result = await analyze(resume.content.slice(0, 3000), job, () => { summary.llmRequests++ })
            if (!result || typeof result.score !== 'number' || !Number.isFinite(result.score)) {
              const error = new Error('Invalid scoring output'); error.code = 'INVALID_LLM_OUTPUT'; throw error
            }
            analysis = result
            usedGroq = true
          } catch (error) {
            summary.llmFailures++
            const reason = error.status === 429 ? 'rate_limited' : error.code === 'INVALID_LLM_OUTPUT' ? 'invalid_output' : 'provider_error'
            summary.llmFailureReasons[reason] = (summary.llmFailureReasons[reason] || 0) + 1
            rateLimited = error.status === 429
          }
        }
        if (!usedGroq) summary.vectorOnlyFallbacks++
        method = usedGroq ? 'vector_groq' : 'vector_only'
        const calibration = calibrateScore(vectorScore, analysis.score, job)
        finalScore = calibration.finalScore
        reason = { ...buildFitReason({ analysis, vectorScore, calibration, usedGroq }), scoringMethod: method }
        await sleep(usedGroq ? 1000 : 500)
      }
      await prisma.job.update({ where: jobWhere(userId, job.id), data: {
        fitScore: finalScore, fitReason: JSON.stringify(reason), status: finalScore >= MATCH_THRESHOLD ? 'MATCHED' : 'SKIPPED',
      } })
      summary.jobsScored++
      scored.push({ title: job.title, company: job.company, vectorScore, finalScore, scoringMethod: method })
      if (finalScore >= MATCH_THRESHOLD) { summary.matched++; summary.matchedJobIds.push(job.id) }
      else summary.skipped++
    }
    if (summary.scoringFailures) throw new Error('Some jobs could not be scored because required embeddings are unavailable')
    finish(summary.vectorOnlyFallbacks ? 'degraded' : 'success')
    return summary
  } catch (error) {
    // No raw SDK/DB errors or resume text may reach callers or structured logs.
    const safeMessages = ['User does not exist', 'No resume available for this user; upload a resume first',
      'Resume embedding unavailable; repair failed', 'Some jobs could not be scored because required embeddings are unavailable',
      'Job ownership validation failed']
    summary.error = safeMessages.includes(error.message) ? error.message : 'Database or matching operation failed'
    if (!summary.scoringFailures) summary.scoringFailures++
    finish('failed')
    const failure = new Error(summary.error)
    failure.summary = summary
    throw failure
  }
}
