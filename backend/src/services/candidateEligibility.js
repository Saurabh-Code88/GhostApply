// All decisions refer to a literal employer clause and explicitly confirmed fields.
// Absence of a skill in a profile or resume never proves inability.
export function analyzeCandidate(records,profile){
 const confirmed=profile?.confirmed||{},requirements=[]
 const seen=new Map()
 const add=(record,field,expected,outcome,reason)=>{
  if(record.citationUnavailable){outcome='unknown';reason+=' Full document requirement could not be matched to a complete current passage within the citation budget.'}
  const normalized=typeof expected==='string'?expected.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim():expected
  const key=JSON.stringify([field,normalized,outcome]),previous=seen.get(key)
  const item={field,expected,candidateValue:confirmed[field]??null,classification:record.classification,sourceIds:record.sourceIds||[record.sourceId].filter(Boolean),evidence:record.text,outcome,reason,citationUnavailable:Boolean(record.citationUnavailable)}
  if(previous!==undefined){const old=requirements[previous];if(old.citationUnavailable&&!item.citationUnavailable||old.classification!=='required'&&item.classification==='required')requirements[previous]=item;return}
  seen.set(key,requirements.length)
  requirements.push(item)
 }
 for(const r of records){
  if(['company','boilerplate','responsibility'].includes(r.classification))continue
  const text=r.text,crossFieldAlternative=/\bor\b[^.;]{0,100}\b(?:experience|certification|portfolio)\b|\b(?:experience|certification|portfolio)\b[^.;]{0,100}\bor\b/i.test(r.text),mandatory=r.classification==='required'&&!crossFieldAlternative,optional=r.classification==='preferred'
  const compare=(field,expected,conflict,reason)=>add(r,field,expected,mandatory&&confirmed[field]!==undefined&&conflict?'conflict':optional?'preferred':confirmed[field]===undefined||!mandatory?'unknown':'consistent',reason)
  const cohort=text.match(/\b(20\d{2})\s+(?:batch|graduates?|graduating (?:batch|class))\b|\b(?:graduat(?:ing|ion)|class|batch)\s+(?:(?:in|of|year)\s+)?(20\d{2})\b/i)
  if(cohort){let years=[...text.matchAll(/\b20\d{2}\b/g)].map(m=>Number(m[0]));const range=text.match(/\b(20\d{2})\s*(?:[-\u2013\u2014]|to)\s*(20\d{2})\b/i);if(range&&Number(range[2])>=Number(range[1])&&Number(range[2])-Number(range[1])<=10)years=Array.from({length:Number(range[2])-Number(range[1])+1},(_,i)=>Number(range[1])+i);compare('graduationYear',years,!years.includes(confirmed.graduationYear),'Only explicit academic cohort years; dates alone are not graduation requirements')}
  const gpa=text.match(/\b(?:c?gpa)\s*(?:of\s*|[:>=]\s*|at least\s*)?(\d+(?:\.\d+)?)(?:\s*(?:\/|out of)\s*(\d+(?:\.\d+)?))?/i)
  if(gpa){const minimum=Number(gpa[1]),scale=gpa[2]?Number(gpa[2]):null,c=confirmed.cgpa;add(r,'cgpa',{minimum,scale},optional?'preferred':!mandatory||!c||scale===null||c.scale!==scale?'unknown':c.value<minimum?'conflict':'consistent',scale===null?'Employer grading scale is unstated; no scale or percentage conversion assumed':'Compare only an identical confirmed grading scale')}
  if(/\b(?:bachelor|master(?:['’]s|s)?\s+(?:degree|of)|ph\.?d|b\.?tech|m\.?tech|degree)\b/i.test(text)||/\bB\.E\./.test(text)){
   const alternatives=[]
   if(/bachelor|b\.?tech/i.test(text)||/\bB\.?E\.?(?=\W|$)/.test(text))alternatives.push('bachelor')
   if(/\bmaster(?:['’]s|s)?(?:\s+degree|\s+of)\b|\bm\.?tech\b|\bm\.?s\b/i.test(text))alternatives.push('master')
   if(/ph\.?d|doctor/i.test(text))alternatives.push('doctorate')
   const degree=String(confirmed.degree||'').toLowerCase(),candidate=/bachelor|b\.?tech|^b\.?e\.?$/.test(degree)?'bachelor':/master|m\.?tech|m\.?s\b/.test(degree)?'master':/ph\.?d|doctor/.test(degree)?'doctorate':null
   // Unrecognized credentials, equivalent routes and related fields require human verification.
   const flexible=/equivalent|preferably/i.test(text)
   add(r,'degree',alternatives,optional?'preferred':!mandatory||!candidate||!alternatives.length||flexible?'unknown':alternatives.includes(candidate)?'consistent':'conflict','Degree alternatives are acceptable routes; preferred degrees are not mandatory exclusions')
  }
  const studyFields=['Computer Science','Computer Engineering','Information Technology','Electrical Engineering','Electronics','Chemistry','Physics','Mechanical Engineering']
  if(/degree|bachelor|master|b\.?tech|B\.E\.|field of study|circuital branches|academic discipline/i.test(text)&&/computer science|engineering|chemistry|physics|circuital|discipline|related field|field of study/i.test(text)){
   const fields=studyFields.filter(f=>text.toLowerCase().includes(f.toLowerCase())),normalized=String(confirmed.fieldOfStudy||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
   const exact=fields.some(f=>f.toLowerCase()===normalized)
   add(r,'fieldOfStudy',fields.length?fields:text,optional?'preferred':mandatory&&exact?'consistent':'unknown',exact?'Confirmed field matches an explicitly listed field; enrollment and degree are checked separately':'Field equivalence and related disciplines require verification')
  }
  const professional=text.match(/\b(\d+(?:\.\d+)?)(?:\s*[-\u2013]\s*\d+)?\+?\s+years?\s+(?:of\s+)?(?:professional|commercial|non[ -]internship)(?:\s+\w+){0,4}\s+experience/i)
  if(professional)compare('professionalExperienceYears',{minimum:Number(professional[1])},confirmed.professionalExperienceYears<Number(professional[1]),'Internships and projects do not count as confirmed professional tenure')
  else if(/\b(?:years? of experience|years? experience|[0-9] years?)\b/i.test(text))add(r,'professionalExperienceYears',text,optional?'preferred':'unknown','Employer experience type or numeric interpretation needs verification')
  if(/\b(?:at least|minimum|one)\b.{0,25}\bprior internship\b/i.test(text))add(r,'internshipExperienceMonths',{priorInternship:true},optional?'preferred':mandatory&&confirmed.internshipExperienceMonths===0?'conflict':'unknown','Positive months do not establish completion of the required prior internship')
  if((/\binternship\b/i.test(text)||/\bintern\b/i.test(r.jobTitle||''))&&/\b(?:available|availability|apply only|full[ -]time|duration)\b/i.test(text)){
   compare('internshipAvailable',true,confirmed.internshipAvailable===false,'General availability does not confirm a particular date range or full-time duration')
   if(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b.*\b20\d{2}\b|\b20\d{2}[-/]\d{1,2}/i.test(text))add(r,'internshipDates',text,optional?'preferred':'unknown','Specific internship dates are not confirmed by general internship availability')
   const duration=text.match(/\b(\d+)\s*[- ]?\s*months?\b/i)
   if(duration||/\b(?:duration|full[ -]time)\b/i.test(text))add(r,'internshipDuration',duration?{months:Number(duration[1])}:/full[ -]time/i.test(text)?{fullTime:true}:{entireDuration:true},optional?'preferred':'unknown','Specific internship duration and hours need separate confirmation')
  }
  else if(/\b(?:candidate|applicant|you|must|should)\b[^.!?\n]{0,35}\b(?:available|availability)\b|\bavailable\s+(?:for|full[ -]time|to (?:join|start)|from|on)\b|\bavailability\s*:|\b(?:full[ -]time employment|start date|joining date)\b/i.test(text))add(r,'employmentAvailability',text,optional?'preferred':'unknown','Employment start dates and hours are not established by general candidate location or internship preferences')
  if(/\b(?:onsite|on-site|in person|from (?:the|our) .{0,35}office)\b/i.test(text))compare('onsiteAvailable',true,confirmed.onsiteAvailable===false,'Onsite availability does not establish relocation or work authorization')
  if(/\b(?:pursuing|currently enrolled|enrolled|current student)\b/i.test(text)&&!/\bor\b[^.;]{0,100}\b(?:recent|completed|graduate)|\b(?:recent|completed|graduate)\b[^.;]{0,100}\bor\b/i.test(text))add(r,'academicEnrollment',text,optional?'preferred':'unknown','Enrollment status is unconfirmed; graduation year does not establish current enrollment')
  if(/\b(?:Tier\s*1|institution|accredited|university|college)\b/i.test(text))add(r,'institution',text,optional?'preferred':'unknown','Institution requirements are separate from degree, field of study and geography')
  if(/\b(?:work authori[sz]|authori[sz]ed to work|eligible countries|not eligible (?:in|from|to work)|cannot hire|only (?:in|from) (?:india|the us|usa|united states|canada|uk|europe|bengaluru|bangalore)|based in|reside in|citizenship|visa)\b/i.test(text))add(r,'geographicEligibility',text,optional?'preferred':'unknown','Location preferences do not establish geographic or legal eligibility')
 }
 const conflicts=requirements.filter(r=>r.outcome==='conflict'),unknowns=requirements.filter(r=>r.outcome==='unknown')
 const confirmedSkillMatches=(confirmed.confirmedSkills||[]).filter(skill=>records.some(r=>(r.skills||[]).some(s=>s.toLowerCase()===skill.toLowerCase())))
 return {status:conflicts.length?'known_conflict':unknowns.length||!profile||!requirements.length?'needs_verification':'no_known_conflicts',label:conflicts.length?'Known eligibility conflict':unknowns.length||!profile||!requirements.length?'Needs verification':'No known eligibility conflicts',requirements,conflicts,unknowns,confirmedSkillMatches,limitations:['Eligibility scans the full current employer document independently of displayed qualifications; uncitable requirements remain verification checks. This is not guaranteed eligibility or hiring probability.','Missing candidate skills are not confirmed mismatches. Only saved user-confirmed fields establish candidate facts.']}
}
