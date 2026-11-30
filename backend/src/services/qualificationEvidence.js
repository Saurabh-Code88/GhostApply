import { skillsIn } from './queryIntent.js'

export const QUALIFICATION_INTRO = 'Source-backed qualifications are listed separately for each job. Candidate eligibility has not been established.'
const preferred = /\b(?:prefer(?:red|ably)?|good[ -]to[ -]have|nice[ -]to[ -]have|bonus|optional|ideally)\b/i
const required = /\b(?:required|requirements?|mandatory|must(?:[ -]have)?|minimum(?: eligibility| qualifications?| criteria)?|essential)\b/i

// Read-only, deliberately conservative. Stored section labels can span several
// headings, so only the actual text establishes qualification status.
export function qualificationClauses(text) {
  const facts=[]; let section='unknown'
  for (const raw of text.split(/\n/)) {
    const line=raw.trim(); if(!line)continue
    const heading=line.replace(/:$/,'')
    if(/^(?:preferred(?: qualifications?| skills?| requirements?)?|good[ -]to[ -]have|nice[ -]to[ -]have|bonus(?: qualifications?)?)$/i.test(heading)){section='preferred';continue}
    if(/^(?:required(?: qualifications?| skills?)?|requirements?|minimum(?: eligibility| qualifications?| criteria){0,2}|must[ -]have)$/i.test(heading)){section='required';continue}
    if(/^(?:responsibilities|what you(?:’|')?ll do)$/i.test(heading)){section='responsibility';continue}
    if(line.length<90&&/^(?:about (?:us|the company)|our (?:company|mission)|benefits)/i.test(heading)){section='company';continue}
    if(line.length<90&&/^(?:about (?:you|the job)|join us)/i.test(heading)){section='unknown';continue}
    for(const piece of (line.length>600?line.split(/(?<=[.!?])\s+/):[line]).flatMap(part=>part.split(/;\s*|\s+(?:but|while)\s+|\s+and\s+(?=[^.;\n]{0,90}\b(?:required|preferred|mandatory|optional)\b)/i))) {
      const value=piece.replace(/^[-*•]\s*/,'').trim();if(!value||value.length>600)continue
      const p=preferred.test(value),r=required.test(value)
      // Negation and mixed modifiers are uncertain, never inferred mandatory.
      const classification=section==='company'||/\b(?:not required|not mandatory|no \w+(?: is)? required|may (?:be|need|require)|might|familiarity)\b/i.test(value)?'unknown':p&&r?'unknown':p?'preferred':r?'required':section
      facts.push({text:value,classification,skills:skillsIn(value)})
      if(facts.length===40)return facts
    }
  }
  return facts
}

export function employerSkills(jobs) {
  const result=[]
  for(const job of jobs) {
    const bySkill=new Map()
    for(const chunk of job.chunks)for(const fact of chunk.facts)for(const skill of fact.skills) {
      const rows=bySkill.get(skill)||[];rows.push({classification:fact.classification,sourceId:chunk.sourceId});bySkill.set(skill,rows)
    }
    for(const [skill,rows] of bySkill) {
      const explicit=new Set(rows.map(r=>r.classification).filter(c=>['required','preferred'].includes(c)))
      const classification=explicit.size>1?'unknown':explicit.size===1?[...explicit][0]:rows.every(r=>r.classification==='responsibility')?'responsibility':'unknown'
      result.push({jobId:job.jobId,skill,classification,sourceIds:[...new Set(rows.filter(r=>explicit.size>1||r.classification===classification).map(r=>r.sourceId))].slice(0,3)})
    }
  }
  return result
}
