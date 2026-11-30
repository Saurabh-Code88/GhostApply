// Read-only conservative review. Never backfills or rewrites stored job metadata.
export function reviewEligibility(job) {
  const title=job.title||'',description=job.description||'',required=[],preferred=[]
  let preferredSection=false
  for(const line of description.split(/\n|(?<=[.!?])\s+/)){
    if(/^\s*(?:preferred|nice to have|bonus)/i.test(line))preferredSection=true
    if(/^\s*(?:required|minimum|must have|responsibilities|what you(?:'|\u2019)?ll do)/i.test(line))preferredSection=false
    // Qualifiers attach to each requirement, not every number in a mixed required/preferred line.
    for(const match of line.matchAll(/\b(\d{1,2})(?:\s*[-\u2013]\s*\d{1,2})?\+?\s+years?\s+(?:of\s+)?(?:(?:non[ -]internship|professional|relevant|hands[ -]on|software development|programming)\s+){0,3}experience\b/gi)){
      const before=line.slice(0,match.index).toLowerCase(),after=line.slice(match.index+match[0].length)
      const preferredAt=Math.max(before.lastIndexOf('preferred'),before.lastIndexOf('nice to have'),before.lastIndexOf('bonus'),before.lastIndexOf('ideally'))
      const requiredAt=Math.max(before.lastIndexOf('required'),before.lastIndexOf('minimum'),before.lastIndexOf('must'))
      const suffixPreferred=/^\s*(?:(?:is|are|strongly)\s+)*(?:preferred|nice to have|a bonus|ideally)\b/i.test(after)
      const suffixRequired=/^\s*(?:(?:is|are)\s+)*(?:required|mandatory|a must)\b/i.test(after)
      const optional=suffixRequired?false:suffixPreferred?true:preferredAt>=0||requiredAt>=0?preferredAt>requiredAt:preferredSection
      ;(optional?preferred:required).push(Number(match[1]))
    }
  }
  const minimumYears=required.length?Math.max(...required):null
  const senior=/\b(senior|sr\.?|staff|principal|architect|manager|director|lead)\b/i.test(title)
  const intern=/\bintern(?:ship)?\b/i.test(title)
  const graduate=/\b(fresher|entry[ -]level|new grad(?:uate)?|graduate (?:program|engineer|developer)|no experience)\b/i.test(title)
  const junior=/\bjunior|\bjr\.?\b/i.test(title)
  let experience=senior?'senior':intern?'internship':graduate?'entry_level':junior?'junior':minimumYears===0?'entry_level':minimumYears!==null?(minimumYears>=5?'senior':minimumYears>=3?'experienced':'junior'):job.experienceLevel||'unknown'
  const ambiguousYears=/\b\d{1,2}\+?\s+years?\b/i.test(description)&&!required.length&&!preferred.length
  const conflicting=(ambiguousYears&&(graduate||junior||intern))||(graduate&&minimumYears>0)||(junior&&minimumYears>2)||(intern&&minimumYears>0)
  if(conflicting)experience='unknown'
  const location=job.location||'',restricted=/\b(u\.?s\.?|usa|united states|canada|europe|uk|united kingdom|germany|australia)\b/i.test(location)
  const india=/\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurugram|gurgaon|kolkata)\b/i.test(location)
  const remote=/\bremote\b/i.test(location)
  const denied=/\b(?:not|no|excluding|except)\s+(?:available (?:in|from)\s+)?india\b|\bindia\s+(?:is\s+)?not eligible\b/i.test(description)
  const explicitRemoteIndia=/\bremote\s+(?:work\s+)?(?:in|from|within)\s+india\b|\bindia\s*[-|,]\s*remote\b|\bremote\s*[-|,]\s*india\b/i.test(location+'\n'+description)
  const geography=denied||restricted?'other':india?(remote?'india_remote':'india'):remote&&explicitRemoteIndia?'india_remote':'unknown'
  return {experience,minimumYears,preferredYears:preferred.length?Math.max(...preferred):null,ambiguousYears,conflicting,geography,remote,requiredExperienceKnown:minimumYears!==null||senior||intern||graduate||junior}
}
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
