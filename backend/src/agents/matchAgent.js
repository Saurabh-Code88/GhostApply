import { groqCooldownMs } from '../utils/groqCooldown.js'
import { runMatching } from '../utils/matchingRun.js'
import { embedSavedResume } from '../utils/resumeEmbedding.js'
import { requireUserId } from '../utils/tenant.js'
import { parseLlmJson, profileSchema, fitSchema } from '../utils/llmJson.js'
import { FAST_MODEL } from '../config/llm.js'
import { completeWithContent } from '../utils/llmCompletion.js'
// src/agents/matchAgent.js
import fs from 'fs'
import pdfParse from 'pdf-parse'
import Groq from 'groq-sdk'
import { prisma, saveResumeEmbedding, saveJobEmbedding } from '../db/client.js'
import pool from '../db/client.js'
import { generateEmbedding } from '../utils/embeddings.js'

let groq
function groqClient() {
  if (!groq) groq = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0, timeout: 30000 })
  return groq
}

// ─── Extract Role Profile from Resume ────────────────────────────────────────
// Called once on resume upload. Returns structured JSON for dynamic keyword gen.
export async function extractRoleProfile(resumeText) {
  try {
    const response = await completeWithContent(groqClient(), {
      model: FAST_MODEL,
      messages: [{
        role: 'user',
        content: `You are a career analyst. Analyze this resume and extract the job search profile for this candidate.

RESUME:
${resumeText.slice(0, 3500)}

Respond ONLY in this exact JSON format (no markdown, no extra text):
{
  "roles": ["<3-5 job title targets, specific and realistic for this candidate's level>"],
  "skills": ["<top 8 technical skills found in resume>"],
  "experienceLevel": "<fresher|0-1yr|1-2yr|2-3yr>",
  "location": "India",
  "searchKeywords": [
    "<8-10 specific search query strings for job boards, combine role+skill+level, include India>",
    "example: junior backend developer node.js India",
    "example: fresher software engineer MERN India"
  ]
}`
      }],
      temperature: 0.1,
      max_tokens: 2048,
    })

    const text = response.choices[0].message.content.trim()
    const profile = parseLlmJson(text, profileSchema)
    if (!profile) throw new Error('Invalid role profile JSON')

    // Validate and sanitize
    return {
      roles: Array.isArray(profile.roles) ? profile.roles.slice(0, 6) : [],
      skills: Array.isArray(profile.skills) ? profile.skills.slice(0, 10) : [],
      experienceLevel: profile.experienceLevel || 'fresher',
      searchKeywords: Array.isArray(profile.searchKeywords) ? profile.searchKeywords.slice(0, 12) : [],
    }
  } catch (err) {
    console.log('  ⚠️ Role profile extraction failed, using defaults:', err.message)
    return {
      roles: ['Software Engineer', 'Backend Developer', 'Full Stack Developer'],
      skills: ['JavaScript', 'Node.js', 'React'],
      experienceLevel: 'fresher',
      searchKeywords: [
        'fresher software engineer India',
        'junior backend developer node.js India',
        'entry level full stack developer India',
        'mern stack developer fresher India',
      ],
    }
  }
}

export async function processResume(pdfPath, userId) {
  requireUserId(userId)
  console.log('Processing resume...')
  const buffer = fs.readFileSync(pdfPath)
  const data = await pdfParse(buffer)
  const resumeText = data.text.replace(/\s+/g, ' ').trim()
  console.log(`  -> Extracted ${resumeText.length} characters`)

  // Extract role profile BEFORE saving (so we have keywords ready)
  console.log('  🤖 Extracting role profile from resume...')
  const profile = await extractRoleProfile(resumeText)
  console.log(`  ✅ Roles: ${profile.roles.join(', ')}`)
  console.log(`  ✅ Keywords: ${profile.searchKeywords.length} search queries generated`)

  const resume = await prisma.resume.upsert({
    where: { userId },
    create: {
      userId,
      content: resumeText,
      targetRoles: JSON.stringify(profile.roles),
      targetSkills: JSON.stringify(profile.skills),
      searchKeywords: JSON.stringify(profile.searchKeywords),
      experienceLevel: profile.experienceLevel,
    },
    update: {
      content: resumeText,
      targetRoles: JSON.stringify(profile.roles),
      targetSkills: JSON.stringify(profile.skills),
      searchKeywords: JSON.stringify(profile.searchKeywords),
      experienceLevel: profile.experienceLevel,
    }
  })

  const result = await embedSavedResume({
    text: resumeText,
    clear: () => pool.query('UPDATE resumes SET embedding = NULL WHERE id = $1 AND userid = $2', [resume.id, userId]),
    generate: generateEmbedding,
    save: embedding => saveResumeEmbedding(resume.id, embedding, userId),
  })
  return { resume, profile, ...result }
}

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
    response = await completeWithContent(groqClient(), {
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

export { analyzeRoleFit, calibrateScore } from '../utils/matchScoring.js'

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
