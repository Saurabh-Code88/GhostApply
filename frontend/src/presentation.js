export const labels={greenhouse:'Greenhouse',lever:'Lever',ashby:'Ashby',smartrecruiters:'SmartRecruiters',custom:'Public career page',onsite:'Onsite',hybrid:'Hybrid',remote:'Remote',entry_level:'Entry level',junior:'Junior',internship:'Internship',experienced:'Experienced',senior:'Senior',unknown:'Not established',software:'Software engineering',backend:'Backend',frontend:'Frontend',full_stack:'Full stack',ai_ml:'AI & machine learning',data:'Data engineering',devops:'DevOps & infrastructure',qa:'Quality engineering',full_time:'Full time',part_time:'Part time',contract:'Contract',temporary:'Temporary',india:'India',india_remote:'Remote · India',other:'Outside India'}
export const human=value=>labels[value]||String(value||'Not established').replaceAll('_',' ')
const candidateLabels={graduationYear:'Graduation year',degree:'Degree',fieldOfStudy:'Field of study',cgpa:'CGPA',professionalExperienceYears:'Professional experience',internshipExperienceMonths:'Internship experience',locationPreferences:'Location preferences',onsiteAvailable:'Onsite availability',internshipAvailable:'Internship availability',academicEnrollment:'Academic enrollment',institution:'Institution requirements',geographicEligibility:'Geographic eligibility',internshipDates:'Internship dates',internshipDuration:'Internship duration',employmentAvailability:'Employment availability'}
export const candidateFieldLabel=field=>candidateLabels[field]||human(field).replace(/([a-z])([A-Z])/g,'$1 $2')
export function candidateValue(value){
 if(value===null||value===undefined)return 'Unknown'
 if(typeof value==='boolean')return value?'Yes':'No'
 if(Array.isArray(value))return value.map(candidateValue).join(', ')||'Unknown'
 if(typeof value==='object'){if(Object.hasOwn(value,'value')&&Object.hasOwn(value,'scale'))return `${value.value} / ${value.scale}`;return Object.entries(value).map(([k,v])=>`${candidateFieldLabel(k)}: ${candidateValue(v)}`).join(', ')}
 return String(value)
}
export const experienceOptions=['internship','entry_level','junior','experienced','senior','unknown']
export const roleOptions=['software','backend','frontend','full_stack','ai_ml','data','devops','qa','unknown']
export const employmentOptions=['full_time','internship','part_time','contract','temporary','unknown']
export const locationOptions=['india','india_remote','unknown','other']
export function dateTime(value){if(!value||Number.isNaN(new Date(value).getTime()))return 'Not available';return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value))+' IST'}
export function initials(value){return String(value||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}
export function cleanFilters(values){return Object.fromEntries(Object.entries(values).map(([key,value])=>[key,typeof value==='string'?value.trim():value]).filter(([,value])=>value!==''&&value!==undefined&&value!==null))}
export function uniqueJobs(jobs=[]){return [...new Map(jobs.map(j=>[j.jobId||j.id,j])).values()]}
// A section label alone is not a qualification. The original source remains visible.
export function isEvidenceStatement(text){return Boolean(text?.trim())&&!/^(?:(?:minimum|basic|required|preferred)\s+)?(?:requirements|qualifications)\s*[:.]?$/i.test(text.trim())}
export function generationNotice(result){
 const status=result?.generation?.status
 if(status==='generated')return {tone:'success',title:'Evidence selection verified',text:'AI chose the sources. Qualification wording and labels come from your retrieved documents.'}
 if(status==='rate_limited')return {tone:'warning',title:'AI rate limit reached',text:`Search evidence is still available. Try again after ${result.generation.retryAfterSeconds||'the indicated'} seconds; no automatic retry will run.`}
 if(status==='invalid_output')return {tone:'warning',title:'AI selection could not be verified',text:'The generated selection was rejected. These source-backed retrieval results remain available.'}
 if(status==='source_changed')return {tone:'warning',title:'Sources changed during your request',text:'The AI selection was discarded. Only revalidated retrieval results are shown.'}
 if(status==='unavailable')return {tone:'warning',title:'AI is unavailable right now',text:'You can still explore the retrieved jobs and qualification evidence below.'}
 return null
}
