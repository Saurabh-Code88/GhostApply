import {createHash} from 'node:crypto'
import {reviewEligibility,reviewRoles,reviewRole} from './jobEligibility.js'
import {qualificationClauses} from './qualificationEvidence.js'
import {analyzeCandidate} from './candidateEligibility.js'
import {skillsIn} from './queryIntent.js'
import {MATCH_WEIGHTS,validateMatchPreferences} from './matchPreferences.js'
export const MATCH_ALGORITHM='match-v1-eligibility-first-1'
const extra={'Express':/\bexpress(?:\.js|js)?\b/i,'MongoDB':/\bmongodb\b/i,'AI':/\b(?:artificial intelligence|generative ai|gen[ -]?ai)\b/i,'RAG':/\b(?:rag|retrieval augmented generation)\b/i,'LLM':/\bllms?\b/i}
export const matchSkills=text=>[...skillsIn(text),...Object.entries(extra).filter(([,p])=>p.test(text)).map(([k])=>k)]
const canonical=value=>String(value).toLowerCase().replace(/nodejs/g,'node.js').replace(/reactjs/g,'react').replace(/expressjs/g,'express').trim()
export const versionHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function scoreMatch(job,profile,preferences={},similarity=null){
 const prefs=validateMatchPreferences(preferences),confirmed=profile?.confirmed??{},review=reviewEligibility(job),roles=reviewRoles(job)
 const facts=qualificationClauses(job.description??'',{completeSource:true}).map(r=>({...r,jobTitle:job.title,sourceIds:[job.id+':'+job.documentHash]}))
 const candidate=analyzeCandidate(facts,profile),conflicts=[...candidate.conflicts],unknowns=[...candidate.unknowns],notes=[]
 const add=(target,field,evidence,reason)=>target.push({field,evidence,reason,outcome:target===conflicts?'conflict':'unknown'})
 const experience=confirmed.professionalExperienceYears
 const tenureClause=facts.find(r=>new RegExp('\\b'+String(review.minimumYears).replace('.','\\.')+'(?:\\s*[-–—]\\s*\\d+)?\\+?\\s+years?','i').test(r.text))?.text
 const flexibleTenure=tenureClause&&/\b(?:flexible|targeting|equivalent (?:experience|route)|preferred|preferably)\b/i.test(tenureClause)
 if(experience!==undefined&&review.minimumYears!==null&&review.requiredExperienceKnown&&!review.conflicting){
  if(experience<review.minimumYears){if(review.projectOrInternshipAccepted||flexibleTenure)add(unknowns,'professionalExperienceYears',tenureClause??job.title,'Flexible or equivalent experience route needs verification; no tenure invented')
   else add(conflicts,'professionalExperienceYears',tenureClause??job.description.match(/[^\n]*years?[^\n]*/i)?.[0]??job.title,`Employer minimum ${review.minimumYears} years exceeds confirmed ${experience} professional years`)}
 }else if(review.experience!=='internship')add(unknowns,'professionalExperienceYears',job.title,'Employer minimum experience or candidate tenure is unknown/conflicting')
 if(review.workplaceConflict||review.geographicConflict)add(unknowns,'location',job.location,'Structured and textual workplace/geographic evidence conflicts')
 if(['unknown','other'].includes(review.geography))add(unknowns,'geographicEligibility',job.location||job.title,'India eligibility is not established; generic remote is insufficient')
 const skillFacts=facts.filter(r=>!['company','boilerplate'].includes(r.classification)),required=[...new Set(skillFacts.filter(r=>r.classification==='required').flatMap(r=>matchSkills(r.text)))],preferred=[...new Set(skillFacts.filter(r=>r.classification==='preferred').flatMap(r=>matchSkills(r.text)))],mentioned=[...new Set(skillFacts.flatMap(r=>matchSkills(r.text)))]
 const known=new Set([...(confirmed.confirmedSkills??[]),...(prefs.primarySkills??[]),...(prefs.secondarySkills??[])].map(canonical))
 const matching=mentioned.filter(s=>known.has(canonical(s))),missing=required.filter(s=>!known.has(canonical(s)))
 if(missing.length)add(unknowns,'confirmedSkills',skillFacts.filter(r=>r.classification==='required'&&matchSkills(r.text).some(s=>missing.includes(s))).map(r=>r.text).join('\n'),'Required skills are not confirmed: '+missing.join(', ')+'. Absence is not proof of inability')
 if(!required.length)notes.push('Employer required-skill set is unstated; skill score uses only observed technical overlap, not invented requirements')
 const targets=(prefs.targetRoles??[]).map(title=>({title,role:reviewRole({title})})),targetRoles=targets.map(t=>t.role).filter(r=>r!=='unknown')
 const role=targets.length?(targets.some(t=>job.title.toLowerCase().includes(t.title.toLowerCase()))||roles.some(r=>targetRoles.includes(r))?1:roles.includes('software')&&targetRoles.some(r=>['backend','frontend','full_stack'].includes(r))?0.7:0):null
 const excluded=(prefs.excludedCompanies??[]).some(c=>canonical(c)===canonical(job.company))||(prefs.excludedRoles??[]).some(r=>job.title.toLowerCase().includes(r.toLowerCase()))
 const normalizedLocation=v=>canonical(v).replace(/bangalore/g,'bengaluru').replace(/gurgaon/g,'gurugram')
 const locations=prefs.preferredLocations??[],workplace=prefs.workplaceTypes??[],employment=prefs.employmentTypes??[],alignment=[]
 if(locations.length)alignment.push(locations.some(l=>normalizedLocation(job.location??'').includes(normalizedLocation(l)))?1:review.geography==='unknown'?null:0)
 if(workplace.length)alignment.push(review.workplaceType==='unknown'||review.workplaceConflict?null:workplace.includes(review.workplaceType)?1:0)
 if(employment.length)alignment.push(job.employmentType==='unknown'||!job.employmentType?null:employment.includes(job.employmentType)?1:0)
 const location=alignment.filter(v=>v!==null),components={role,skills:mentioned.length?matching.length/(required.length||mentioned.length):null,experience:experience===undefined||review.conflicting?null:review.minimumYears!==null&&review.requiredExperienceKnown?(experience>=review.minimumYears?1:0):review.experience==='internship'?1:null,semantic:similarity===null?null:Math.max(0,Math.min(1,similarity)),location:location.length?location.reduce((a,b)=>a+b,0)/location.length:null}
 // Optional mentions cannot inflate required-skill coverage above one.
 if(required.length)components.skills=required.filter(s=>known.has(canonical(s))).length/required.length
 const weights=prefs.weights??MATCH_WEIGHTS,coverage=Object.keys(components).filter(k=>components[k]!==null).reduce((s,k)=>s+weights[k],0),score=similarity===null?null:coverage?Math.round(Object.entries(components).reduce((s,[k,v])=>s+(v??0)*weights[k],0)/coverage*100):null
 if(prefs.salary)notes.push('Salary expectation saved; no comparable structured employer salary evidence, so salary is unscored')
 const eligibility=conflicts.length?'confirmed_conflict':unknowns.length||candidate.status==='needs_verification'?'needs_verification':'compatible'
 return {score,components,weights,coverage,eligibility,strong:score!==null&&score>=75&&eligibility==='compatible'&&!excluded&&(role??0)>=0.6,excluded,matchingSkills:matching,missingRequiredSkills:missing,preferredSkills:preferred,experience:review,conflicts,unknowns,requirements:candidate.requirements,evidence:facts.slice(0,80),notes,semanticPending:similarity===null,algorithm:MATCH_ALGORITHM,disclaimer:'Heuristic compatibility, not probability of hiring; missing facts remain unverified'}
}
