// All decisions refer to a literal employer clause and explicitly confirmed fields.
// Absence of a skill in a profile or resume never proves inability.
export function analyzeCandidate(records,profile){
 const confirmed=profile?.confirmed||{},requirements=[]
 const add=(record,field,expected,outcome,reason)=>requirements.push({field,expected,candidateValue:confirmed[field]??null,classification:record.classification,sourceIds:record.sourceIds||[record.sourceId],evidence:record.text,outcome,reason})
 for(const r of records){
  const text=r.text,crossFieldAlternative=/\bor\b[^.;]{0,100}\b(?:experience|certification|portfolio)\b|\b(?:experience|certification|portfolio)\b[^.;]{0,100}\bor\b/i.test(r.text),mandatory=r.classification==='required'&&!crossFieldAlternative,optional=r.classification==='preferred'
  const compare=(field,expected,conflict,reason)=>add(r,field,expected,mandatory&&confirmed[field]!==undefined&&conflict?'conflict':optional?'preferred':confirmed[field]===undefined||!mandatory?'unknown':'consistent',reason)
  const cohort=text.match(/\b(20\d{2})\s+(?:graduates?|graduating (?:batch|class))\b|\b(?:graduat(?:ing|ion)|class|batch)\s+(?:(?:in|of|year)\s+)?(20\d{2})\b/i)
  if(cohort){let years=[...text.matchAll(/\b20\d{2}\b/g)].map(m=>Number(m[0]));const range=text.match(/\b(20\d{2})\s*(?:[-\u2013\u2014]|to)\s*(20\d{2})\b/i);if(range&&Number(range[2])>=Number(range[1])&&Number(range[2])-Number(range[1])<=10)years=Array.from({length:Number(range[2])-Number(range[1])+1},(_,i)=>Number(range[1])+i);compare('graduationYear',years,!years.includes(confirmed.graduationYear),'Only explicit academic cohort years; dates alone are not graduation requirements')}
  const gpa=text.match(/\b(?:c?gpa)\s*(?:of\s*|[:>=]\s*|at least\s*)?(\d+(?:\.\d+)?)(?:\s*(?:\/|out of)\s*(\d+(?:\.\d+)?))?/i)
  if(gpa){const minimum=Number(gpa[1]),scale=gpa[2]?Number(gpa[2]):null,c=confirmed.cgpa;add(r,'cgpa',{minimum,scale},optional?'preferred':!mandatory||!c||scale===null||c.scale!==scale?'unknown':c.value<minimum?'conflict':'consistent',scale===null?'Employer grading scale is unstated; no scale or percentage conversion assumed':'Compare only an identical confirmed grading scale')}
  if(/\b(?:bachelor|master|ph\.?d|b\.?tech|m\.?tech|degree)\b/i.test(text)){
   const alternatives=[]
   if(/bachelor|b\.?tech|b\.?e\b/i.test(text))alternatives.push('bachelor')
   if(/master|m\.?tech|m\.?s\b/i.test(text))alternatives.push('master')
   if(/ph\.?d|doctor/i.test(text))alternatives.push('doctorate')
   const degree=String(confirmed.degree||'').toLowerCase(),candidate=/bachelor|b\.?tech|b\.?e\b/.test(degree)?'bachelor':/master|m\.?tech|m\.?s\b/.test(degree)?'master':/ph\.?d|doctor/.test(degree)?'doctorate':null
   // Unrecognized credentials, equivalent routes and related fields require human verification.
   const flexible=/equivalent|related|preferably/i.test(text)
   add(r,'degree',alternatives,optional?'preferred':!mandatory||!candidate||!alternatives.length||flexible?'unknown':alternatives.includes(candidate)?'consistent':'conflict','Degree alternatives are acceptable routes; preferred degrees are not mandatory exclusions')
   if(/computer science|engineering|chemistry|physics|circuital|discipline|related field/i.test(text))add(r,'fieldOfStudy',text,optional?'preferred':'unknown','Field equivalence and related disciplines require verification; no unsupported equivalence inferred')
  }
  if(!/\b(?:degree|bachelor|master|ph\.?d)\b/i.test(text)&&/\b(?:circuital branches|field of study|academic discipline|computer science only)\b/i.test(text))add(r,'fieldOfStudy',text,optional?'preferred':'unknown','Academic field and branch equivalence require verification')
  const professional=text.match(/\b(\d+(?:\.\d+)?)(?:\s*[-\u2013]\s*\d+)?\+?\s+years?\s+(?:of\s+)?(?:professional|commercial|non[ -]internship)(?:\s+\w+){0,4}\s+experience/i)
  if(professional)compare('professionalExperienceYears',{minimum:Number(professional[1])},confirmed.professionalExperienceYears<Number(professional[1]),'Internships and projects do not count as confirmed professional tenure')
  else if(/\b(?:years? of experience|years? experience|[0-9] years?)\b/i.test(text))add(r,'professionalExperienceYears',text,optional?'preferred':'unknown','Employer experience type or numeric interpretation needs verification')
  if(/\b(?:at least|minimum|one)\b.{0,25}\bprior internship\b/i.test(text))add(r,'internshipExperienceMonths',{priorInternship:true},optional?'preferred':mandatory&&confirmed.internshipExperienceMonths===0?'conflict':'unknown','Positive months do not establish completion of the required prior internship')
  if((/\binternship\b/i.test(text)||/\bintern\b/i.test(r.jobTitle||''))&&/\b(?:available|availability|apply only|full[ -]time|duration)\b/i.test(text)){
   compare('internshipAvailable',true,confirmed.internshipAvailable===false,'General availability does not confirm a particular date range or full-time duration')
   if(/\b20\d{2}\b|\b(?:months?|duration|full[ -]time)\b/i.test(text))add(r,'internshipAvailable',text,'unknown','Specific dates and duration need confirmation beyond the general availability field')
  }
  else if(/\b(?:available|availability|full[ -]time employment|start date|joining date)\b/i.test(text))add(r,'employmentAvailability',text,optional?'preferred':'unknown','Employment start dates and hours are not established by general candidate location or internship preferences')
  if(/\b(?:onsite|on-site|in person|from (?:the|our) .{0,35}office)\b/i.test(text))compare('onsiteAvailable',true,confirmed.onsiteAvailable===false,'Onsite availability does not establish relocation or work authorization')
  if(/\b(?:Tier\s*1|pursuing|currently enrolled|work authori[sz]|eligible countries|not eligible|cannot hire|only (?:in|from)|based in)\b/i.test(text))add(r,'locationPreferences',text,optional?'preferred':'unknown','Enrollment, institution and geographic/legal restrictions require explicit verification; preferences are not legal eligibility')
 }
 const conflicts=requirements.filter(r=>r.outcome==='conflict'),unknowns=requirements.filter(r=>r.outcome==='unknown')
 const confirmedSkillMatches=(confirmed.confirmedSkills||[]).filter(skill=>records.some(r=>(r.skills||[]).some(s=>s.toLowerCase()===skill.toLowerCase())))
 return {status:conflicts.length?'known_conflict':unknowns.length||!profile||!requirements.length?'needs_verification':'no_known_conflicts',label:conflicts.length?'Known eligibility conflict':unknowns.length||!profile||!requirements.length?'Needs verification':'No known eligibility conflicts',requirements,conflicts,unknowns,confirmedSkillMatches,limitations:['Bounded selected source evidence only; additional employer requirements may exist. This is not guaranteed eligibility or hiring probability.','Missing candidate skills are not confirmed mismatches. Only saved user-confirmed fields establish candidate facts.']}
}
