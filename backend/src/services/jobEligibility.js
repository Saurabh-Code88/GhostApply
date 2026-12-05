import { reviewExperience, reviewLocation } from '../utils/jobClassification.js'
import { classifyRole } from '../utils/jobDocument.js'
// Read-time interpretation only: persisted documents/hashes and adapter versions
// remain unchanged. Incidental technology mentions in descriptions are not roles.
export function reviewRole(job) {
 const title=job.title||''
 if(/\b(?:sales|gtm|marketing|recruiter|account executive|product manager|business development|artist|designer|compliance)\b/i.test(title))return 'unknown'
 if(/\b(?:qa|quality assurance|sdet|test(?:ing)?|automation\s*(?:&|and)\s*quality)\b/i.test(title))return 'qa'
 if(/\b(?:engineer(?:ing)?|develop(?:er|ment)|intern|research(?:er| scientist)?|scientist)\b/i.test(title)&&/\b(?:ai|ml|machine learning|artificial intelligence|gen[ -]?ai|generative ai|llms?|rag)\b/i.test(title)&&! /\b(?:qa|quality assurance|sdet|test(?:ing)?)\b/i.test(title))return 'ai_ml'
 return classifyRole(title,job.department??job.providerMetadata?.team??'unknown')
}
export function reviewRoles(job) {
 const primary=reviewRole(job)
 if(primary==='unknown')return ['unknown']
 if(primary==='qa')return ['qa']
 return [...new Set([primary,classifyRole(job.title||'',job.department??job.providerMetadata?.team??'')])].filter(r=>r!=='unknown')
}

const locationText=value=>String(value||'').toLowerCase().replace(/bangalore/g,'bengaluru').replace(/gurgaon/g,'gurugram')
// Read-only conservative review. Never backfills or rewrites stored job metadata.
export function reviewEligibility(job) {
 const review={...reviewExperience(job.title,job.description,job.experienceLevel||'unknown'),...reviewLocation(job.location,job.description)}
 const metadata=job.providerMetadata?.location
 const supplied=job.workplaceType??metadata?.workplaceType
 const structured=['remote','hybrid','onsite'].includes(supplied)?supplied:null
 const text=job.location+'\n'+job.description
 // Only explicit workplace clauses count. Mentoring a remote team or mentioning
 // a company office is not sufficient evidence of this vacancy's workplace.
 const onsite=/\b(?:no remote (?:work |working )?options?|no remote work|(?:this (?:role|position) (?:is|requires)|work(?:ing)?|based)\s+(?:fully\s+)?on[ -]?site|work(?:ing)? (?:from|in) (?:the |our )?office|(?:on[ -]?site)[ -]only)\b/i.test(text)
 const hybrid=/\b(?:this (?:role|position) is |work(?:ing)? (?:in )?)hybrid\b|\bhybrid\b/i.test(job.location||'')||/\b(?:this (?:role|position) is|work(?:ing)? (?:in )?a?|workplace(?: type)?\s*:)\s*hybrid\b/i.test(job.description||'')
 const remote=review.remote||/\b(?:this (?:role|position) is|workplace(?: type)?\s*:)\s*(?:fully\s+)?remote\b|\bwork[ -]from[ -]home\b/i.test(text)
 const textual=hybrid?'hybrid':onsite?'onsite':remote?'remote':null
 review.workplaceConflict=Boolean(structured&&((structured==='remote'&&(onsite||hybrid))||(structured!=='remote'&&textual==='remote')))
 review.workplaceType=structured??textual??'unknown'
 review.remote=review.workplaceType==='remote'&&!review.workplaceConflict
 if(review.workplaceType==='hybrid'||review.workplaceType==='onsite'){if(review.geography==='india_remote')review.geography='india'}
 const storedIndiaRemote=job.locationEligibility==='india_remote'
 // Preserve normalized provider evidence but never override explicit country
 // restrictions. The original text review detects denials and foreign-only rules.
 if(storedIndiaRemote&&review.remote&&['india','india_remote'].includes(review.geography))review.geography='india_remote'
 if(review.remote&&review.geography==='india')review.geography='india_remote'
 review.geographicConflict=Boolean(storedIndiaRemote&&['other','unknown'].includes(review.geography))
 review.locationEvidence={structuredWorkplace:structured,textualWorkplace:textual,storedGeography:job.locationEligibility??'unknown',textualGeography:reviewLocation(job.location,job.description).geography}
 // Structured adapter geography can restrict a textual inference; never promote unknown.
 if(job.provider&&job.provider!=='greenhouse'&&['unknown','other'].includes(job.locationEligibility))review.geography=job.locationEligibility
 return review
}
export function eligible(job,strict) {
  const roles=reviewRoles(job)
  if(strict.roleCategory&&!roles.includes(strict.roleCategory)||strict.roleCategories&&!strict.roleCategories.some(r=>roles.includes(r)))return false
  const review=reviewEligibility(job)
  if(strict.provider&&strict.provider!==(job.provider??job.source)||strict.company&&strict.company!==job.company||strict.companySourceId&&strict.companySourceId!==job.companySourceId)return false
  if(strict.location&&!locationText(job.location).includes(locationText(strict.location)))return false
  if(strict.workplaceType&&(review.workplaceType!==strict.workplaceType||review.workplaceConflict))return false
  if(strict.employmentType&&strict.employmentType!=='internship'&&job.employmentType!==strict.employmentType)return false
  // The numeric range describes acceptable employer minimums, not a guessed candidate tenure.
  if(strict.minExperienceYears!==undefined&&(review.minimumYears===null||review.minimumYears<strict.minExperienceYears))return false
  if(strict.excludeInternships&&(review.experience==='internship'||/\bintern(?:ship)?\b/i.test(job.title)||job.employmentType==='internship')||strict.excludeSenior&&review.experience==='senior')return false
  if(strict.experienceLevel){
    const levels=strict.experienceLevel==='junior'?['junior','entry_level']:[strict.experienceLevel]
    if(!levels.includes(review.experience)||review.conflicting)return false
    if(['entry_level','junior'].includes(strict.experienceLevel)&&review.minimumYears===null)return false
  }
  if(strict.maxExperienceYears!==undefined&&review.minimumYears===null)return false
  if(strict.maxExperienceYears!==undefined&&(review.experience==='senior'&&strict.maxExperienceYears<5||review.conflicting||(!review.requiredExperienceKnown)||review.minimumYears!==null&&review.minimumYears>strict.maxExperienceYears))return false
  if(strict.employmentType==='internship'&&review.experience!=='internship')return false
  if(strict.excludeIndia&&review.geography!=='other')return false
  if(strict.locationEligibility==='india'&&!['india','india_remote'].includes(review.geography))return false
  if(strict.locationEligibility==='india_remote'&&review.geography!=='india_remote')return false
  if(['other','unknown'].includes(strict.locationEligibility)&&review.geography!==strict.locationEligibility)return false
  if(strict.remote!==undefined&&(review.remote!==strict.remote||review.workplaceConflict||review.workplaceType==='unknown'))return false
  if(['india','india_remote'].includes(strict.locationEligibility)&&review.geographicConflict)return false
  return true
}

// Unknowns never enter ranked results as confirmed matches. This diagnostic
// partition is shared by API summaries and historical replay, not a fallback.
export function assessConstraints(job,strict) {
 const review=reviewEligibility(job),matches=eligible(job,strict)
 if(matches)return {status:'confirmed',reasons:[],review}
 const reasons=[]
 const roles=strict.roleCategories??(strict.roleCategory?[strict.roleCategory]:[])
 if(roles.length&&!roles.some(r=>reviewRoles(job).includes(r)))reasons.push('ROLE_CONFLICT')
 if((strict.minExperienceYears!==undefined||strict.maxExperienceYears!==undefined||['entry_level','junior'].includes(strict.experienceLevel))&&review.minimumYears===null)reasons.push('EXPERIENCE_UNKNOWN')
 if(review.experience==='senior'&&(['entry_level','junior'].includes(strict.experienceLevel)||strict.maxExperienceYears!==undefined&&strict.maxExperienceYears<5))reasons.push('EXPERIENCE_CONFLICT')
 if(review.conflicting)reasons.push('EXPERIENCE_CONFLICT')
 if(review.workplaceConflict)reasons.push('WORKPLACE_CONFLICT')
 if(review.geographicConflict)reasons.push('GEOGRAPHIC_CONFLICT')
 if((strict.remote!==undefined||strict.workplaceType)&&review.workplaceType==='unknown')reasons.push('WORKPLACE_UNKNOWN')
 if(strict.locationEligibility&&review.geography==='unknown')reasons.push('GEOGRAPHY_UNKNOWN')
 if(!reasons.length)reasons.push('CONSTRAINT_CONFLICT')
 // Known role/workplace/experience conflicts take precedence over unrelated
 // missing metadata. Re-evaluate only the unknown dimensions to distinguish them.
 const relaxed={...strict}
 if(reasons.includes('EXPERIENCE_UNKNOWN')){delete relaxed.minExperienceYears;delete relaxed.maxExperienceYears;delete relaxed.experienceLevel}
 if(reasons.includes('WORKPLACE_UNKNOWN')){delete relaxed.remote;delete relaxed.workplaceType}
 if(reasons.includes('GEOGRAPHY_UNKNOWN'))delete relaxed.locationEligibility
 const uncertain=reasons.some(r=>r.endsWith('_UNKNOWN'))&&!reasons.some(r=>r.endsWith('_CONFLICT'))&&eligible(job,relaxed)
 return {status:uncertain?'uncertain':'excluded',reasons,review}
}
