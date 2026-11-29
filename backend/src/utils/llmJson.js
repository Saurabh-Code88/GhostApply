// Parse the first balanced object, respecting braces and escapes inside strings.
export function parseLlmJson(text, schema = {}) {
  if (typeof text !== 'string') return null
  const start = text.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let quoted = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') quoted = false
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try {
          const value = JSON.parse(text.slice(start, i + 1))
          for (const [key, validate] of Object.entries(schema)) {
            if (!Object.hasOwn(value, key) || !validate(value[key])) return null
          }
          return value
        } catch {
          return null
        }
      }
    }
  }
  return null
}

const string = value => typeof value === 'string'
const strings = value => Array.isArray(value) && value.every(string)
export const profileSchema = {
  roles: strings,
  skills: strings,
  experienceLevel: string,
  searchKeywords: strings,
}
export const fitSchema = {
  score: value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100,
  matchedSkills: strings,
  missingSkills: strings,
  reason: string,
  talkingPoint: string,
}
export const hiringSchema = {
  isHiring: value => typeof value === 'boolean',
  confidence: value => ['high', 'medium', 'low'].includes(value),
  roleMentioned: string,
  companyName: string,
  location: string,
  keyRequirements: string,
  description: string,
}
