import {EXPERIENCE_LEVELS} from './jobDocument.js'
export function discoveryCoverage(jobs=[]) {
  const relevant=jobs.filter(job=>job.relevant),certain=relevant.filter(job=>['india','india_remote'].includes(job.locationEligibility))
  return {relevantEngineering:relevant.length,india:relevant.filter(job=>job.locationEligibility==='india').length,
    remoteIndia:relevant.filter(job=>job.locationEligibility==='india_remote').length,unknownGeography:relevant.filter(job=>job.locationEligibility==='unknown').length,
    declaredInternships:certain.filter(job=>job.employmentType==='internship').length,
    // Experience buckets deliberately exclude uncertain-country jobs; none is silently counted as India eligible.
    indiaExperience:Object.fromEntries(EXPERIENCE_LEVELS.map(level=>[level,certain.filter(job=>job.experienceLevel===level).length]))}
}
