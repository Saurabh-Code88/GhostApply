import {createHash} from 'node:crypto'
import {reviewEligibility} from './jobEligibility.js'
import {qualificationClauses} from './qualificationEvidence.js'
import {analyzeCandidate} from './candidateEligibility.js'
import {skillsIn} from './queryIntent.js'
import {MATCH_WEIGHTS,validateMatchPreferences} from './matchPreferences.js'
import {classifyRoleFamily,classifyCareerLevel,normalizeJobTitle} from './roleIntelligence.js'
export const MATCH_ALGORITHM='match-v2-fresher-gated-4'
const extra={'Express':/\bexpress(?:\.js|js)?\b/i,'MongoDB':/\bmongodb\b/i,'Django':/\bdjango\b/i,'Flask':/\bflask\b/i,'AI':/\b(?:artificial intelligence|generative ai|gen[ -]?ai)\b/i,'RAG':/\b(?:rag|retrieval augmented generation)\b/i,'LLM':/\bllms?\b/i}
export const matchSkills=text=>[...skillsIn(text),...Object.entries(extra).filter(([,p])=>p.test(text)).map(([k])=>k)]
const canonical=value=>String(value).toLowerCase().replace(/nodejs/g,'node.js').replace(/reactjs/g,'react').replace(/expressjs/g,'express').trim()
export const versionHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
function acceptsAlternative(text,skill,known){
 return text.split(/\b(?:and|but|while)\b|;/i).some(part=>{
  const marker=[...part.matchAll(/\b(?:such as|one of|like|including)\b|e\.g\./gi)].at(-1)
  const group=marker?part.slice(marker.index+marker[0].length):part
  return matchSkills(group).includes(skill)&&/\b(?:or|one of|such as|like)\b|e\.g\./i.test(part)&&matchSkills(group).some(s=>known.has(canonical(s)))
 })
}
export function scoreMatch(job,profile,preferences={},similarity=null,roleAssessment=classifyRoleFamily(job)){
 const prefs=validateMatchPreferences(preferences),confirmed=profile?.confirmed??{},review=reviewEligibility(job)
 const facts=qualificationClauses(job.description??'',{completeSource:true}).map(r=>({...r,jobTitle:job.title,sourceIds:[(job.id??job.providerJobId)+':'+job.documentHash]}))
 const eligibilityFacts=qualificationClauses(job.description??'',{completeSource:true,eligibilityOnly:true}).map(r=>({...r,jobTitle:job.title,sourceIds:[job.id+':'+job.documentHash]}))
 if(/\b20\d{2}\s+(?:batch|graduates?)\b|\b(?:batch|class)\s+(?:of\s+)?20\d{2}\b/i.test(job.title))eligibilityFacts.push({text:job.title,jobTitle:job.title,classification:'required',sourceIds:[job.id+':'+job.documentHash]})
 const candidate=analyzeCandidate(eligibilityFacts,profile),conflicts=[...candidate.conflicts],unknowns=[...candidate.unknowns],notes=[],career=classifyCareerLevel(job)
 const add=(target,field,evidence,reason)=>target.push({field,evidence,reason,outcome:target===conflicts?'conflict':'unknown'})
 const experience=confirmed.professionalExperienceYears
 // The shared tenure parser resolves numeric clauses; do not duplicate them as generic unknowns.
 if(experience!==undefined&&review.minimumYears!==null&&!review.alternativeEntryRoute)for(let i=unknowns.length-1;i>=0;i--)if(unknowns[i].field==='professionalExperienceYears'&&review.experienceEvidence.some(e=>e.text.includes(unknowns[i].evidence)||unknowns[i].evidence.includes(e.text)))unknowns.splice(i,1)
 const tenureClause=review.experienceEvidence?.find(r=>r.classification==='required'&&r.minimum===review.minimumYears)?.text
 const tenureLine=tenureClause?job.description.split('\n').find(line=>line.includes(tenureClause))??tenureClause:''
 const alternativeTenure=/\b(?:projects?|internships?)\b[^.!?\n]{0,60}\b(?:accepted|count|equivalent)\b|\b(?:equivalent|academic)\b[^.!?\n]{0,45}\b(?:projects?|internships?)\b|\bor\b[^.!?\n]{0,80}\b(?:recent (?:cs )?(?:graduate|degree)|equivalent (?:hands[ -]on )?work)\b/i.test(tenureClause??'')||/\btargeting\b[^\n]{0,160}\b(?:this is flexible|flexible for equivalent)\b/i.test(tenureLine)
 if(experience!==undefined&&review.minimumYears!==null&&review.requiredExperienceKnown){
  if(experience<review.minimumYears){if(alternativeTenure||review.experienceEvidence.some(e=>e.classification==='required'&&e.minimum===review.minimumYears&&e.kind==='skill_practice'))add(unknowns,'professionalExperienceYears',tenureClause??job.title,'Explicit alternative route or skill-practice duration needs verification; professional tenure is not invented or substituted')
   else add(conflicts,'professionalExperienceYears',tenureClause??job.description.match(/[^\n]*years?[^\n]*/i)?.[0]??job.title,`Employer minimum ${review.minimumYears} years exceeds confirmed ${experience} professional years`)}
 }else if(review.experience!=='internship'&&!review.entryRouteConfirmed)add(unknowns,'professionalExperienceYears',job.title,'Employer minimum experience or candidate tenure is unknown/conflicting')
 if(experience===0&&['senior','experienced'].includes(career.level))add(conflicts,'careerLevel',career.evidence.at(-1).text,'The employer title or declared level establishes experienced/senior scope, not a fresher role. No numeric years inferred')
 if((career.level==='internship'||job.employmentType==='internship')&&confirmed.internshipAvailable===false)add(conflicts,'internshipAvailable',job.title,'Saved confirmed internship availability is false; employment preferences do not override this fact')
 if(review.geography==='other')add(conflicts,'geographicEligibility',job.location||job.title,'This vacancy is outside the requested India discovery scope; remote is not worldwide eligibility')
 if(review.workplaceConflict||review.geographicConflict)add(unknowns,'location',job.location,'Structured and textual workplace/geographic evidence conflicts')
 if(['unknown','other'].includes(review.geography))add(unknowns,'geographicEligibility',job.location||job.title,'India eligibility is not established; generic remote is insufficient')
 const skillFacts=facts.filter(r=>!['company','boilerplate'].includes(r.classification)),required=[...new Set(skillFacts.filter(r=>r.classification==='required').flatMap(r=>matchSkills(r.text)))],preferred=[...new Set(skillFacts.filter(r=>r.classification==='preferred').flatMap(r=>matchSkills(r.text)))],mentioned=[...new Set(skillFacts.flatMap(r=>matchSkills(r.text)))]
 const known=new Set([...(confirmed.confirmedSkills??[]),...(prefs.primarySkills??[]),...(prefs.secondarySkills??[])].map(canonical))
 const matching=mentioned.filter(s=>known.has(canonical(s))),missing=required.filter(s=>!known.has(canonical(s))&&!skillFacts.some(r=>r.classification==='required'&&acceptsAlternative(r.text,s,known)))
 if(missing.length)add(unknowns,'confirmedSkills',skillFacts.filter(r=>r.classification==='required'&&matchSkills(r.text).some(s=>missing.includes(s))).map(r=>r.text).join('\n'),'Required skills are not confirmed: '+missing.join(', ')+'. Absence is not proof of inability')
 if(!required.length)notes.push('Employer required-skill set is unstated; skill score uses only observed technical overlap, not invented requirements')
 if(review.entryRouteConfirmed)notes.push('Employer explicitly accepts freshers. A numeric minimum is not invented when none is stated.')
 const targets=(prefs.targetRoles??[]).map(title=>({title,role:classifyRoleFamily({title}).primary})),targetRoles=targets.map(t=>t.role).filter(r=>r!=='unknown')
 const role=targets.length?(roleAssessment.families.some(r=>targetRoles.includes(r))?1:roleAssessment.primary==='software'&&targetRoles.some(r=>['backend','frontend','full_stack'].includes(r))?0.7:0):null
 const normalizedTitle=normalizeJobTitle(job.title),excluded=(prefs.excludedCompanies??[]).some(c=>canonical(c)===canonical(job.company))||(prefs.excludedRoles??[]).some(r=>{const n=normalizeJobTitle(r),scope=n.match(/\b(?:senior|staff|principal|manager|director|lead|architect)\b/)?.[0];return normalizedTitle.includes(n)||scope&&new RegExp('\\b'+scope+'\\b').test(normalizedTitle)})
 if(role===0)add(conflicts,'roleFamily',job.title,'The title does not establish a requested software development role family')
 if(excluded)add(conflicts,'excludedPreference',job.title,'Matches a saved excluded company, role or career scope')
 const normalizedLocation=v=>canonical(v).replace(/bangalore/g,'bengaluru').replace(/gurgaon/g,'gurugram')
 const locations=prefs.preferredLocations??[],workplace=prefs.workplaceTypes??[],employment=prefs.employmentTypes??[],alignment=[]
 if(locations.length)alignment.push(locations.some(l=>normalizedLocation(job.location??'').includes(normalizedLocation(l)))?1:review.geography==='unknown'?null:0)
 if(workplace.length)alignment.push(review.workplaceType==='unknown'||review.workplaceConflict?null:workplace.includes(review.workplaceType)?1:0)
 if(employment.length)alignment.push(job.employmentType==='unknown'||!job.employmentType?null:employment.includes(job.employmentType)?1:0)
 const location=alignment.filter(v=>v!==null),components={role,skills:mentioned.length?matching.length/(required.length||mentioned.length):null,experience:experience===undefined||review.conflicting?null:review.minimumYears!==null&&review.requiredExperienceKnown?(experience>=review.minimumYears?1:0):review.experience==='internship'?1:null,semantic:similarity===null?null:Math.max(0,Math.min(1,similarity)),location:location.length?location.reduce((a,b)=>a+b,0)/location.length:null}
 // Optional mentions cannot inflate required-skill coverage above one.
 if(required.length)components.skills=1-missing.length/required.length
 const weights=prefs.weights??MATCH_WEIGHTS,coverage=Object.keys(components).filter(k=>components[k]!==null).reduce((s,k)=>s+weights[k],0),relevanceScore=similarity===null?null:coverage?Math.round(Object.entries(components).reduce((s,[k,v])=>s+(v??0)*weights[k],0)/coverage*100):null
 if(prefs.salary)notes.push('Salary expectation saved; no comparable structured employer salary evidence, so salary is unscored')
 const eligibility=conflicts.length?'confirmed_conflict':unknowns.length?'needs_verification':'compatible'
 const opportunityClass=eligibility==='confirmed_conflict'?'unsuitable':eligibility==='compatible'?'compatible':'promising',score=opportunityClass==='unsuitable'?null:relevanceScore
 const fresherPriority=review.minimumYears===0?0:['entry_level','internship'].includes(career.level)?1:career.level==='junior'?2:3
 return {score,relevanceScore,opportunityClass,fresherPriority,roleAssessment,career,components,weights,coverage,eligibility,strong:score!==null&&score>=75&&eligibility==='compatible'&&!excluded&&(role??0)>=0.6,excluded,matchingSkills:matching,missingRequiredSkills:missing,preferredSkills:preferred,experience:review,conflicts,unknowns,requirements:candidate.requirements,evidence:facts.slice(0,80),notes,semanticPending:similarity===null,algorithm:MATCH_ALGORITHM,disclaimer:'Eligibility gates precede weighted relevance. No compatibility score for unsuitable jobs. Missing facts remain unverified; not hiring probability'}
}
