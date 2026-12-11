import { skillsIn } from './queryIntent.js'


const preferred = /\b(?:prefer(?:red|ably)?|good[ -]to[ -]have|nice[ -]to[ -]have|bonus|optional|ideally|added advantage|a (?:strong )?plus)\b/i
const required = /^(?:required|requirements?|mandatory|must[ -]have|minimum(?: eligibility| qualifications?| criteria)?|essential)\b|\b(?:required|mandatory|a must)[.!)]?$|\bmust (?:have|be|know|possess|demonstrate)\b|\brequired for (?:this|the) (?:role|position)\b|\bapply only if\b/i

// Read-only, deliberately conservative. Stored section labels can span several
// headings, so only the actual text establishes qualification status.
export const eligibilitySignal = /\b(?:graduat\w*|cohort|batch|class of|c?gpa|degree|bachelor|master|ph\.?d|b\.?e\.?|b\.?tech|field of study|circuital|pursuing|enrolled|tier|institution|college|university|experience|internship|available|availability|duration|onsite|on-site|in person|office|countries|country|work authori[sz]|not eligible|cannot hire|based in|start date|joining date)\b/i
const marketing = /\b(?:funding|funded|series [a-f]|valuation|raised|announced|milestone|founded|our history|our mission|market leader|trusted by|million customers|billion|company history)\b/i
const genericCulture=/\b(?:innovation starts with you|our goal is to motivate|come make history|we embrace an .{0,25}culture|our .{1,40}office serves as|our software engineers are self-starters)\b/i
export function qualificationClauses(text,{completeSource=false,eligibilityOnly=false}={}) {
  const facts=[],seen=new Set(); let section='unknown'
  for (const raw of text.split(/\n/)) {
    const line=raw.trim(); if(!line)continue
    const heading=line.replace(/^[^\p{L}\p{N}]+/u,'').replace(/^\d+[.)]\s*/,'').replace(/[\s*_:\u003f]+$/,'').trim()
    if(/^(?:what it takes|what (?:you bring|we(?:'|\u2019)?re looking for|we are looking for|are we looking for)|who you are|your (?:skills and experience|qualifications)|basic qualifications|eligibility(?: criteria)?|skills required|required skills and qualifications)$/i.test(heading)){section='required';continue}
    // Notes can contain eligibility clauses after responsibilities or benefits.
    // Reset scope without inventing mandatory status for the entire notes section.
    if(/^(?:please note|important notes?|additional information)$/i.test(heading)){section='unknown';continue}
    if(/^(?:even better if you have|what would be a bonus)$/i.test(heading)){section='preferred';continue}
    if(/^(?:your (?:role|responsibilities)|what you will do|the role|key responsibilities|about the role)$/i.test(heading)){section='responsibility';continue}
    if(/^(?:testimonials?|(?:hear|learn) from (?:our )?(?:former )?interns?|intern (?:stories|experiences)|why .+\??|our culture|perks(?: and benefits)?|equal opportunit(?:y|ies)|life as an intern.*|don't take our word.*|our past interns.*|what you(?:'|\u2019)?ll gain|what we value|inclusion @.*|join us in securing.*|our technology)$/i.test(heading)){section='boilerplate';continue}
    if(/^(?:preferred(?: qualifications?| skills?| requirements?)?|good[ -]to[ -]have|nice[ -]to[ -]have|bonus(?: qualifications?)?)$/i.test(heading)){section='preferred';continue}
    if(/^(?:required(?: qualifications?| (?:technical )?skills?(?: sets?)?)?|qualifications|eligibility(?:\s*(?:&|and)\s*experience)?|key skills|skills?\s*(?:&|and)\s*experience|requirements?|minimum(?: eligibility| qualifications?| criteria| requirements?){0,2}|must[ -]have)$/i.test(heading)){section='required';continue}
    if(/^(?:responsibilities|what you(?:\u2019|')?ll do)$/i.test(heading)){section='responsibility';continue}
    if(/^(?:what we use|our tech(?:nology)? stack|tech(?:nology)? stack|technologies we use)$/i.test(heading)){section='unknown';continue}
    if(line.length<90&&/^(?:about (?:us|(?:the )?company)|our (?:company|mission)|benefits)/i.test(heading)){section='company';continue}
    if(line.length<90&&/^(?:about (?:you|the job)|join us)/i.test(heading)){section='unknown';continue}
    if(/^about [^.!?]{1,65}$/i.test(heading)){section='unknown';continue}
    if(section==='boilerplate'||/\b(?:former intern|intern testimonial|as an intern (?:here|at)|my internship (?:at|with)|equal opportunity employer|we celebrate diversity)\b/i.test(line))continue
    if(section==='company'&&!skillsIn(line).length)continue
    for(const piece of (line.length>600?line.split(/(?<=[.!?])\s+/):[line]).flatMap(part=>part.split(/;\s*|\s+(?:but|while)\s+/i))) {
      const value=piece.replace(/^[-*\u2022]\s*/,'').trim();if(!value||!eligibilityOnly&&value.length>600)continue
      if(/^(?:qualifications?|skills?|experience|education|location|benefits|responsibilities|what you(?:'|\u2019)?ll (?:do|bring))\s*[:.]?$/i.test(value)||/[,;:]$|\b(?:and|or|with|including|such as|of|to|in|by|for|the|a|an)$/i.test(value))continue
      // At a stored window boundary, an unpunctuated fragment is not a complete requirement.
      if(!completeSource&&(value===text.trim().split('\n').at(-1)?.trim())&&text.length>600&&!/[.!?]$/.test(value))continue
      const p=preferred.test(value),r=required.test(value)
      // Negation and mixed modifiers are uncertain, never inferred mandatory.
      const classification=section==='company'||/\b(?:not required|not mandatory|no \w+(?: is)? required|may (?:be|need|require)|might|familiarity)\b/i.test(value)?'unknown':p&&r?'unknown':p?'preferred':r?'required':section
      if(eligibilityOnly&&!eligibilitySignal.test(value))continue
      // A prior requirements heading must not turn corporate milestones into qualifications.
      if(marketing.test(value)&&!r&&!p&&!/\b(?:experience|degree|graduates?|c?gpa|must|skills?)\b/i.test(value))continue
      if(!eligibilityOnly&&genericCulture.test(value)&&!r&&!p)continue
      const key=value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
      if(seen.has(classification+'|'+key))continue
      seen.add(classification+'|'+key)
      facts.push({text:value,classification,skills:skillsIn(value)})
      if(!eligibilityOnly&&facts.length===(completeSource?240:40))return facts
    }
  }
  return facts
}

// Independent full-document scan, not a semantic/display shortlist. Source text is
// already bounded by ingestion; only eight additional citation passages per job are retained.
export function selectEligibilityEvidence(job,chunks) {
  const records=qualificationClauses(job.description||'',{completeSource:true,eligibilityOnly:true}).map(r=>({...r,jobTitle:job.title}))
  const critical=r=>/\b(?:graduat\w*|cohort|c?gpa)\b/i.test(r.text)?0:1
  const sources=[],ordered=[...records].sort((a,b)=>(a.classification==='required'?0:1)-(b.classification==='required'?0:1)||critical(a)-critical(b))
  const matches=new Map()
  for(const record of ordered){
    const chunk=chunks.find(c=>c.jobId===job.jobId&&c.documentHash===job.documentHash&&c.text.includes(record.text))
    if(chunk&&(sources.some(c=>c.chunkId===chunk.chunkId)||sources.length<8)){
      if(!sources.some(c=>c.chunkId===chunk.chunkId))sources.push(chunk)
      matches.set(record,chunk.chunkId)
    }
  }
  return {sources,records:records.map(r=>({...r,sourceIds:matches.has(r)?[matches.get(r)]:[],citationUnavailable:!matches.has(r)}))}
}

// Classification uses the complete current source; displayed clauses must occur verbatim
// in one verified passage. Cross-window fragments are omitted, never reconstructed by inference.
export function selectQualificationPassages(description,chunks,skills=[]) {
  const facts=qualificationClauses(description,{completeSource:true})
  const selected=chunks.map(chunk=>({...chunk,facts:facts.filter(f=>chunk.text.includes(f.text))}))
  const weight=f=>/\b(?:202\d|cgpa|gpa|degree|bachelor|master|professional experience|internship|onsite|on-site|available|availability)\b/i.test(f.text)?5:f.classification==='required'?3:f.classification==='preferred'?2:f.classification==='responsibility'?1:0
  selected.sort((a,b)=>b.facts.reduce((n,f)=>n+weight(f)+f.skills.filter(s=>skills.includes(s)).length,0)-a.facts.reduce((n,f)=>n+weight(f)+f.skills.filter(s=>skills.includes(s)).length,0)||a.chunkIndex-b.chunkIndex)
  const seen=[]
  return selected.filter(c=>c.facts.length).slice(0,4).map(c=>({...c,facts:c.facts.filter(f=>{
    const normalized=f.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    if(seen.some(s=>s.classification===f.classification&&(s.text===normalized||normalized.length>45&&(s.text.includes(normalized)||normalized.includes(s.text)))))return false
    seen.push({text:normalized,classification:f.classification});return true
  })})).filter(c=>c.facts.length)
}
