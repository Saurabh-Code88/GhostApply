export const MATCH_THRESHOLD = 52
export const MIN_VECTOR_SCORE_FOR_ANALYSIS = 25
export const MIN_VECTOR_SCORE_FOR_MATCH = 30
export const VECTOR_WEIGHT = 0.30
export const GROQ_WEIGHT = 0.70


function clampScore(score) {
  const value = Number(score)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function jobSearchText(job) {
  return `${job.title || ''} ${job.company || ''} ${job.description || ''}`.toLowerCase()
}

export function buildJobEmbeddingText(job) {
  return [
    job.title,
    job.company,
    job.location,
    job.salary,
    job.description
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}

export function analyzeRoleFit(job) {
  const title = (job.title || '').toLowerCase()
  const text = jobSearchText(job)
  const reasons = []
  let penalty = 0
  let bonus = 0
  let hardSkip = false

  if (/\b(manager|lead|senior|sr\.?|principal|staff|architect|director|head)\b/.test(title)) {
    hardSkip = true
    penalty += 35
    reasons.push('senior/leadership title')
  }

  const hasFrontend = /\b(frontend|front-end|front end|ui developer|react developer|angular developer|vue developer)\b/.test(text)
  const hasBackend = /\b(backend|back-end|back end|full.?stack|fullstack|mern|node|node\.js|express|api|server|postgres|postgresql|redis|websocket|software engineer|software developer|sde)\b/.test(text)

  if (hasFrontend && !hasBackend) {
    penalty += 12
    reasons.push('frontend-only role')
  }

  if (/\b(internship|intern)\b/.test(title) && !/\b(software|backend|full stack|fullstack|mern|node)\b/.test(title)) {
    penalty += 8
    reasons.push('non-software internship')
  }

  if (/\b(manual testing|qa|quality analyst|test engineer|support engineer|technical support|business analyst|data analyst|wordpress|salesforce|devops|sre)\b/.test(text)) {
    penalty += 12
    reasons.push('off-target role family')
  }

  const targetSignals = [
    /\bbackend\b/,
    /\bfull stack\b|\bfullstack\b/,
    /\bmern\b/,
    /\bnode\b|\bnode\.js\b/,
    /\bexpress\b/,
    /\bpostgres\b|\bpostgresql\b/,
    /\bredis\b/,
    /\bwebsocket\b|\bwebsockets\b/,
    /\bdocker\b/,
    /\bapi\b|\brest\b/
  ]
  const signalCount = targetSignals.filter(pattern => pattern.test(text)).length
  bonus += Math.min(signalCount * 2, 10)

  if (!hasBackend && !/\b(software engineer|software developer|sde|full.?stack|fullstack)\b/.test(text)) {
    penalty += 10
    reasons.push('weak software/backend signal')
  }

  return { hardSkip, penalty, bonus, reasons }
}

export function calibrateScore(vectorScore, groqScore, job) {
  const roleFit = analyzeRoleFit(job)
  const safeVectorScore = clampScore(vectorScore)
  const safeGroqScore = clampScore(groqScore)

  if (roleFit.hardSkip) {
    return {
      finalScore: Math.min(40, Math.max(0, safeVectorScore - roleFit.penalty)),
      roleFit,
      cappedGroqScore: safeGroqScore,
      capReason: 'Hard-skipped senior/leadership role.'
    }
  }

  const vectorConfidenceModifier = safeVectorScore < 30 ? -5 : safeVectorScore < 35 ? -2 : 0
  const adjustedGroqScore = safeGroqScore + vectorConfidenceModifier
  const blendedScore = (safeVectorScore * VECTOR_WEIGHT) + (adjustedGroqScore * GROQ_WEIGHT)
  const adjustedScore = blendedScore + roleFit.bonus - roleFit.penalty

  let finalScore = clampScore(adjustedScore)

  if (safeVectorScore < MIN_VECTOR_SCORE_FOR_MATCH) {
    finalScore = Math.min(finalScore, MATCH_THRESHOLD - 1)
  }

  return {
    finalScore,
    roleFit,
    cappedGroqScore: adjustedGroqScore,
    capReason: vectorConfidenceModifier < 0
      ? `Low vector confidence (${safeVectorScore}) applied ${vectorConfidenceModifier} adjustment to Groq score.`
      : ''
  }
}

export function buildFitReason({ analysis, vectorScore, calibration, usedGroq }) {
  const reasonParts = [
    usedGroq ? analysis.reason : 'Scored by vector similarity with role-fit calibration.',
    calibration.capReason,
    calibration.roleFit.reasons.length
      ? `Role-fit adjustment: ${calibration.roleFit.reasons.join(', ')}.`
      : ''
  ].filter(Boolean)

  return {
    reason: reasonParts.join(' '),
    matchedSkills: Array.isArray(analysis.matchedSkills) ? analysis.matchedSkills : [],
    missingSkills: Array.isArray(analysis.missingSkills) ? analysis.missingSkills : [],
    talkingPoint: analysis.talkingPoint || '',
    vectorScore,
    groqScore: usedGroq ? clampScore(analysis.score) : null,
    cappedGroqScore: usedGroq ? calibration.cappedGroqScore : null,
    calibration: {
      threshold: MATCH_THRESHOLD,
      minVectorForMatch: MIN_VECTOR_SCORE_FOR_MATCH,
      vectorWeight: usedGroq ? VECTOR_WEIGHT : 1,
      groqWeight: usedGroq ? GROQ_WEIGHT : 0,
      rolePenalty: calibration.roleFit.penalty,
      roleBonus: calibration.roleFit.bonus,
      roleReasons: calibration.roleFit.reasons
    }
  }
}

export function parseEmbedding(raw) {
  if (!raw) return null
  if (Array.isArray(raw)) return raw.map(Number)
  if (typeof raw === 'string') return JSON.parse(raw).map(Number)
  if (typeof raw === 'object') return Object.values(raw).map(Number)
  return null
}
