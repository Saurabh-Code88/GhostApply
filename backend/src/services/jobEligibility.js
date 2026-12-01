import { reviewExperience, reviewLocation } from '../utils/jobClassification.js'
// Read-only conservative review. Never backfills or rewrites stored job metadata.
export function reviewEligibility(job) { return { ...reviewExperience(job.title, job.description, job.experienceLevel || 'unknown'), ...reviewLocation(job.location, job.description) } }
export function eligible(job,strict) {
  const review=reviewEligibility(job)
  if(strict.excludeInternships&&(review.experience==='internship'||/\bintern(?:ship)?\b/i.test(job.title)||job.employmentType==='internship')||strict.excludeSenior&&review.experience==='senior')return false
  if(strict.experienceLevel){
    const levels=strict.experienceLevel==='junior'?['junior','entry_level']:[strict.experienceLevel]
    if(!levels.includes(review.experience)||review.conflicting)return false
  }
  if(strict.maxExperienceYears!==undefined&&review.minimumYears===null&&!['entry_level','internship'].includes(review.experience))return false
  if(strict.maxExperienceYears!==undefined&&(review.experience==='senior'&&strict.maxExperienceYears<5||review.conflicting||(!review.requiredExperienceKnown)||review.minimumYears!==null&&review.minimumYears>strict.maxExperienceYears))return false
  if(strict.employmentType==='internship'&&review.experience!=='internship')return false
  if(strict.excludeIndia&&review.geography!=='other')return false
  if(strict.locationEligibility==='india'&&!['india','india_remote'].includes(review.geography))return false
  if(strict.locationEligibility==='india_remote'&&review.geography!=='india_remote')return false
  if(['other','unknown'].includes(strict.locationEligibility)&&review.geography!==strict.locationEligibility)return false
  if(strict.remote!==undefined&&review.remote!==strict.remote)return false
  return true
}
