import { reviewExperience, reviewLocation } from './jobClassification.js'
import { Parser } from 'htmlparser2'
import { decodeHTML } from 'entities'
import { createHash } from 'node:crypto'

export const ROLE_CATEGORIES = ['software', 'backend', 'frontend', 'full_stack', 'ai_ml', 'data', 'devops', 'qa', 'unknown']
export const EXPERIENCE_LEVELS = ['internship', 'entry_level', 'junior', 'experienced', 'senior', 'unknown']
export const EMPLOYMENT_TYPES = ['internship', 'full_time', 'part_time', 'contract', 'temporary', 'unknown']
export function htmlToText(value) {
  let html = value
  // Decode encoded HTML tags, not arbitrary <T> source text. Text entities are
  // decoded separately after parsing so C++ template names never become DOM tags.
  const htmlTags = new Set('html body head title meta link div p section article header footer main aside nav h1 h2 h3 h4 h5 h6 ul ol li br hr tr td th table tbody thead tfoot blockquote span strong b em i u s a code pre font small sup sub script style iframe noscript svg template img figure figcaption dl dt dd input button form'.split(' '))
  for (let i = 0; i < 2; i++) html = html.replace(/&(?:amp;){0,2}lt;(\/?[a-z][\s\S]{0,4000}?)&(?:amp;){0,2}gt;/gi, (encoded, tag) => {
    const name = tag.match(/^\/?([a-z0-9]+)/i)?.[1]?.toLowerCase()
    return htmlTags.has(name) ? decodeHTML(decodeHTML(decodeHTML(encoded))) : encoded
  })
  const parts = [], blocked = []
  const breakTags = new Set(['p','div','section','article','h1','h2','h3','h4','h5','h6','ul','ol','li','br','tr','blockquote'])
  const parser = new Parser({
    onopentag(name) {
      if (['script','style','iframe','noscript','svg','template'].includes(name)) blocked.push(name)
      if (!blocked.length && breakTags.has(name)) parts.push('\n', name === 'li' ? '- ' : '')
    },
    ontext(text) { if (!blocked.length) parts.push(text) },
    onclosetag(name) { if (blocked.at(-1) === name) blocked.pop(); else if (!blocked.length && breakTags.has(name)) parts.push('\n') }
  }, { decodeEntities: true })
  parser.end(html)
  return decodeHTML(decodeHTML(parts.join(''))).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
export function classifyExperience(title, description = '') { return reviewExperience(title, description).experience }
export function classifyLocation(location, description = '') { return reviewLocation(location, description).geography }
export function classifyRole(title, department = '') {
  const t = title.toLowerCase()
  if(/\b(artist|designer|compliance|content developer|curriculum|data cent(?:er|re)|technical writer|product manager)\b/.test(t))return 'unknown'
  if(/\b(electrical|mechanical|civil|structural|hardware|manufacturing|chemical|field service|sales engineer|solutions engineer|support engineer|technical support)\b/.test(t)&&!/\bsoftware\b/.test(t))return 'unknown'
  if (/\b(backend|back.end)\b/.test(t)) return 'backend'
  if (/\b(frontend|front.end)\b/.test(t)) return 'frontend'
  if (/\bfull[ -]?stack\b/.test(t)) return 'full_stack'
  if (/\b(machine learning|artificial intelligence|ai|ml|deep learning|nlp)\b/.test(t)) return 'ai_ml'
  if (/\b(data engineer|analytics engineer|data scientist)\b/.test(t)) return 'data'
  if (/\b(devops|sre|site reliability|cloud engineer|platform engineer|infrastructure engineer)\b/.test(t)) return 'devops'
  if (/\b(qa|quality assurance|sdet|test engineer|test automation engineer|software test(?:ing|er)?|quality engineer(?:ing)?)\b/.test(t)) return 'qa'
  if (/\b(software|developer|programmer|engineering intern|graduate engineer|sde)\b|\bengineer\s*[-–]\s*dev(?:elopment)?\b/.test(t)) return 'software'
  if (/\bengineer\b/.test(t) && /\b(software|engineering|technology|r&d)\b/i.test(department)) return 'software'
  return 'unknown'
}
export function normalizeJob(raw, company) {
  if (!raw || !Number.isSafeInteger(raw.id) || raw.id <= 0 || typeof raw.title !== 'string' || !raw.title.trim() || raw.title.length > 1000 || typeof raw.content !== 'string' || !raw.content.trim() || raw.content.length > 2000000) throw new Error('INVALID_JOB')
  const url = new URL(raw.absolute_url)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('INVALID_JOB_URL')
  if (Buffer.byteLength(url.href, 'utf8') > 2000) throw new Error('INVALID_JOB_URL')
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^gh_src$/.test(key)) url.searchParams.delete(key)
  const description = htmlToText(raw.content)
  if (!description) throw new Error('EMPTY_DESCRIPTION')
  const title = htmlToText(raw.title)
  let location = typeof raw.location?.name === 'string' ? htmlToText(raw.location.name).slice(0, 1000) : ''
  if ((!location || /^(hybrid|on[ -]?site|multiple locations?|not specified|unspecified)$/i.test(location)) && Array.isArray(raw.offices)) {
    const offices = raw.offices.map(office => typeof office?.location === 'string' && office.location.trim() ? office.location : office?.name).filter(value => typeof value === 'string').map(htmlToText)
    location = [...new Set([location, ...offices].filter(Boolean))].join(' | ').slice(0, 1000)
  }
  if (!title) throw new Error('EMPTY_TITLE')
  const department = Array.isArray(raw.departments) ? raw.departments.filter(x => typeof x?.name === 'string').map(x => htmlToText(x.name)).join(', ').slice(0, 1000) : ''
  const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value) : null
  const metadata = Array.isArray(raw.metadata) ? raw.metadata : []
  const employment = metadata.find(x => /employment type|employment_type|job type/i.test(x?.name || ''))?.value
  const e = typeof employment === 'string' ? employment.toLowerCase() : ''
  const experienceLevel = classifyExperience(title, description)
  const employmentType = /intern/.test(e) || /\bintern(?:ship)?\b/i.test(title) ? 'internship' : /full[ -]?time/.test(e) ? 'full_time' : /part[ -]?time/.test(e) ? 'part_time' : /contract/.test(e) ? 'contract' : /tempor/.test(e) ? 'temporary' : 'unknown'
  const roleCategory = classifyRole(title, department), locationEligibility = classifyLocation(location, description)
  const document = { title, company: company.name, description, location, department, employmentType, roleCategory, experienceLevel, locationEligibility }
  return { ...document, providerJobId: String(raw.id), boardToken: company.token, source: 'greenhouse', url: url.href,
    postedAt: date(raw.first_published), providerUpdatedAt: date(raw.updated_at),
    documentHash: createHash('sha256').update(JSON.stringify(document)).digest('hex'),
    relevant: roleCategory !== 'unknown' && locationEligibility !== 'other' }
}
