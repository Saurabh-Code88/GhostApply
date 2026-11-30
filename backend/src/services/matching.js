import { groqCooldownMs } from '../utils/groqCooldown.js'
import { runMatching } from '../utils/matchingRun.js'
import { parseLlmJson, fitSchema } from '../utils/llmJson.js'
import { FAST_MODEL } from '../config/llm.js'
import { completeWithContent } from '../utils/llmCompletion.js'
import { getLlmClient } from './llm.js'
import { prisma, saveResumeEmbedding, saveJobEmbedding } from '../db/client.js'
import pool from '../db/client.js'
import { generateEmbedding } from '../utils/embeddings.js'

let groqBlockedUntil = 0
async function analyzeWithGroq(resumeText, job, onRequest) {
  if (Date.now() < groqBlockedUntil) { const error = new Error('Groq cooldown active'); error.status = 429; throw error }
  const prompt = `You are a strict technical recruiter for an Indian CS final-year student looking for junior software engineering roles.

Be conservative. Do not reward generic overlap. Penalize senior/lead/manager roles, frontend-only internships, support/QA/manual testing roles, and roles with little backend/full-stack/software engineering relevance.

RESUME:
${resumeText.slice(0, 3000)}

JOB: ${job.title} at ${job.company}
DESCRIPTION:
${job.description.slice(0, 2000)}

Analyze the fit and respond in this EXACT JSON format (no markdown, no extra text):
{
  "score": <number 0-100>,
  "matchedSkills": ["skill1", "skill2"],
  "missingSkills": ["skill1", "skill2"],
  "reason": "<2 sentence explanation of why this is or isn't a good fit>",
  "talkingPoint": "<one specific thing from their job description the candidate should mention in outreach>"
}`

  let response
  try {
    response = await completeWithContent(await getLlmClient(), {
      model: FAST_MODEL,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.2,
      max_tokens: 2048,
    }, { onRequest })
  } catch (error) {
    if (error.status === 429) {
      groqBlockedUntil = Date.now() + groqCooldownMs(error.headers)
    }
    throw error
  }

  const analysis = parseLlmJson(response.choices[0].message.content, fitSchema)
  return analysis
}

let matching = false
export async function runMatchAgent(userId, options = {}) {
  if (matching) throw new Error('A matching run is already active in this process')
  matching = true
  try {
    return await runMatching(userId, options, { prisma, pool, generateEmbedding,
      saveResumeEmbedding, saveJobEmbedding, analyze: analyzeWithGroq })
  } finally {
    matching = false
  }
}
