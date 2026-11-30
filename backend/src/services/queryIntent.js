import { HttpError } from '../utils/httpError.js'
import { ROLE_CATEGORIES, EXPERIENCE_LEVELS, EMPLOYMENT_TYPES } from '../utils/jobDocument.js'
export const TECHNOLOGIES = {
  'Node.js': /\bnode(?:\.js|js)?\b/i, 'React': /\breact(?:\.js|js)?\b/i, 'PostgreSQL': /\bpostgres(?:ql)?\b/i,
  'TypeScript': /\btypescript\b/i, 'JavaScript': /\bjavascript\b/i, 'Python': /\bpython\b/i,
  'Docker': /\bdocker\b/i, 'Kubernetes': /\bkubernetes\b|\bk8s\b/i, 'C++': /(?<!\w)c\+\+(?!\w)/i,
  'C#': /(?<!\w)c#(?!\w)/i, 'Java': /\bjava\b/i, 'Go': /\bgolang\b|\bgo programming\b/i,
  'SQL': /\bsql\b/i, 'AWS': /\baws\b/i, 'TensorFlow': /\btensorflow\b/i, 'PyTorch': /\bpytorch\b/i
}
export const skillsIn = text => Object.entries(TECHNOLOGIES).filter(([,pattern])=>pattern.test(text)).map(([name])=>name)
export const technicalText = text => text.toLowerCase().replace(/c\+\+/g,'cpp').replace(/c#/g,'csharp').replace(/node\.js/g,'nodejs').replace(/react\.js/g,'reactjs')
export function understandQuery(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['query','filters','limit','useResume'].includes(k)))throw new HttpError(400,'INVALID_QUERY','Unsupported search request')
  const {query,filters={},limit=5,useResume=false}=input
  if(typeof query!=='string'||!query.trim()||query.length>800||!Number.isInteger(limit)||limit<1||limit>10||typeof useResume!=='boolean'||!filters||typeof filters!=='object'||Array.isArray(filters))throw new HttpError(400,'INVALID_QUERY','Use a question up to 800 characters, limit 1-10 and valid filters')
  const enums={roleCategory:ROLE_CATEGORIES,experienceLevel:EXPERIENCE_LEVELS,employmentType:EMPLOYMENT_TYPES,locationEligibility:['india','india_remote','other','unknown']}
  const allowed=[...Object.keys(enums),'location','company','remote','maxExperienceYears','fetchedWithinDays']
  for(const [name,value] of Object.entries(filters)){
    if(!allowed.includes(name))throw new HttpError(400,'INVALID_QUERY','Unsupported filter')
    if(value===null)continue
    if(enums[name]&&!enums[name].includes(value)||['location','company'].includes(name)&&(typeof value!=='string'||!value.trim()||value.length>100)||name==='remote'&&typeof value!=='boolean'||['maxExperienceYears','fetchedWithinDays'].includes(name)&&(!Number.isInteger(value)||value<0||value>(name==='fetchedWithinDays'?365:40)))throw new HttpError(400,'INVALID_QUERY','Invalid filter value')
  }
  // Excluded terms do not become positive ranking preferences. Preserve "no experience".
  const positive=query.replace(/\b(?:not|no|excluding|except|avoid)\s+(?:(?:in|from)\s+)?india\b/gi,' ').replace(/\bnon[ -]internship\b/gi,' ').replace(/\b(?:not|no|exclude|excluding|avoid|without)\s+(?:(?:looking for|interested in|any|a|an|the)\s+)?(?:internships?|junior|senior|backend|frontend|full[ -]?stack|remote|python|react(?:\.js)?|node(?:\.js)?|java|typescript|c\+\+|c#)\b/gi,' ')
  if(!/[\p{L}\p{N}]/u.test(positive))throw new HttpError(400,'INVALID_QUERY','Add positive search terms in addition to exclusions')
  const inferred={}
  if(/\b(?:not|no|excluding|except|avoid)\s+(?:(?:in|from)\s+)?india\b/i.test(query))inferred.excludeIndia=true
  if(/\b(?:not|no|exclude|avoid)\s+(?:(?:looking for|interested in|a|an|any)\s+)?intern(?:ship)?s?\b/i.test(query))inferred.excludeInternships=true
  if(/\b(?:not|no|exclude|avoid)\s+(?:(?:looking for|interested in|any)\s+)?(?:senior|staff|principal|managerial)\b/i.test(query))inferred.excludeSenior=true

  if(/\b(?:fresher|entry[ -]level|new grad(?:uate)?|graduate|no (?:professional )?experience|minimal (?:professional )?experience)\b/i.test(positive)){inferred.experienceLevel='entry_level';inferred.maxExperienceYears=0}
  else if(/\bjunior\b/i.test(positive)){inferred.experienceLevel='junior';inferred.maxExperienceYears=2}
  if(/\bintern(?:ship)?s?\b/i.test(positive))inferred.employmentType='internship'
  if(/\bremote (?:from|in) india\b|\bindia[ -]remote\b/i.test(positive)){inferred.locationEligibility='india_remote';inferred.remote=true}
  else if(/\bindia\b/i.test(positive))inferred.locationEligibility='india'
  else if(/\bremote\b/i.test(positive))inferred.remote=true
  if(/\b(?:not|no|avoid)\s+remote\b/i.test(query))inferred.remote=false
  const max=positive.match(/\b(?:at most|up to|maximum|max)\s+(\d{1,2})\s+years?\b/i)
  if(max)inferred.maxExperienceYears=Number(max[1])
  if(/\b(?:today|last 24 hours)\b/i.test(positive))inferred.fetchedWithinDays=1
  const strict={...inferred,...filters}
  // An explicit experience selection replaces inferred experience AND its inferred numeric cap.
  if(Object.hasOwn(filters,'experienceLevel')&&!Object.hasOwn(filters,'maxExperienceYears'))delete strict.maxExperienceYears
  if(Object.hasOwn(filters,'locationEligibility'))delete strict.excludeIndia
  if(Object.hasOwn(filters,'experienceLevel'))delete strict.excludeSenior
  if(filters.employmentType==='internship'||filters.experienceLevel==='internship')delete strict.excludeInternships
  for(const key of Object.keys(strict))if(strict[key]===null)delete strict[key]
  const role=/\bback[ -]?end\b/i.test(positive)?'backend':/\bfront[ -]?end\b|\breact/i.test(positive)?'frontend':/\bfull[ -]?stack\b/i.test(positive)?'full_stack':/\bdevops\b|\bkubernetes\b/i.test(positive)?'devops':/\bmachine learning\b|\bartificial intelligence\b|\bai\b/i.test(positive)?'ai_ml':null
  // Early-career role requests are strict: a junior ML vacancy is not a junior backend match.
  if(['entry_level','junior'].includes(strict.experienceLevel)&&role&&!Object.hasOwn(filters,'roleCategory'))strict.roleCategory=role
  const skills=skillsIn(positive),words=technicalText(positive).match(/[a-z][a-z0-9]{1,30}/g)||[]
  const stop=new Set('the and for with using from in of a an roles role jobs job opportunities developer engineer engineering software professional experience requiring minimal entry level junior graduate internships internship new fresher no years at most maximum up to remote india today'.split(' '))
  const keywords=[...new Set([...skills.flatMap(s=>s==='PostgreSQL'?['postgresql','postgres']:s==='Node.js'?['nodejs','node']:s==='React'?['react','reactjs']:[technicalText(s)]),...(role?[role.replace('_',' ')]:[]),...words.filter(w=>!stop.has(w))])].slice(0,16)
  return {question:query.trim(),semanticQuery:positive.replace(/\s+/g,' ').trim(),strict,preferences:{role,skills},keywords,keywordQuery:keywords.join(' OR '),limit,useResume,explicitFilters:{...filters}}
}
