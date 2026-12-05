import {DISCOVERY_PROVIDERS} from '../config/discoveryProviders.js'
import { HttpError } from '../utils/httpError.js'
import { ROLE_CATEGORIES, EXPERIENCE_LEVELS, EMPLOYMENT_TYPES } from '../utils/jobDocument.js'
import { verifiedEmployers } from '../config/greenhouse.js'
// Explicit employer syntax only. The legacy catalog is the standalone fallback;
// application searches pass owner-scoped stored labels, not legal-identity claims.
// Technology mentions (for example "using Docker") never become constraints.

const escapePattern=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
export function companyIntent(query,employers=verifiedEmployers){
  const matches=employers.filter(({name})=>{
    const employer=escapePattern(name),positive=query.replace(new RegExp(`\\b(?:not|except|excluding|avoid|without)\\s+(?:(?:at|with|for|from)\\s+)?${employer}(?=$|[^\\p{L}\\p{N}])`,'giu'),' ')
    return new RegExp(`\\b(?:at|with|for|from)\\s+${employer}(?=$|[^\\p{L}\\p{N}])`,'iu').test(positive)
  })
  return matches.length===1?matches[0].name:null
}
export const TECHNOLOGIES = {
  'Node.js': /\bnode(?:\.js|js)?\b/i, 'React': /\breact(?:\.js|js)?\b/i, 'PostgreSQL': /\bpostgres(?:ql)?\b/i,
  'TypeScript': /\btypescript\b/i, 'JavaScript': /\bjavascript\b/i, 'Python': /\bpython\b/i,
  'Docker': /\bdocker\b/i, 'Kubernetes': /\bkubernetes\b|\bk8s\b/i, 'C++': /(?<!\w)c\+\+(?!\w)/i,
  'C#': /(?<!\w)c#(?!\w)/i, 'Java': /\bjava\b/i, 'Go': /\bgolang\b|\bgo programming\b/i,
  'SQL': /\bsql\b/i, 'AWS': /\baws\b/i, 'TensorFlow': /\btensorflow\b/i, 'PyTorch': /\bpytorch\b/i
}
export const skillsIn = text => Object.entries(TECHNOLOGIES).filter(([,pattern])=>pattern.test(text)).map(([name])=>name)
export const technicalText = text => text.toLowerCase().replace(/c\+\+/g,'cpp').replace(/c#/g,'csharp').replace(/node\.js/g,'nodejs').replace(/react\.js/g,'reactjs')
export function understandQuery(input,employers=verifiedEmployers) {
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['query','filters','limit','useResume'].includes(k)))throw new HttpError(400,'INVALID_QUERY','Unsupported search request')
  const {query,filters={},limit=5,useResume=false}=input
  if(typeof query!=='string'||!query.trim()||query.length>800||!Number.isInteger(limit)||limit<1||limit>10||typeof useResume!=='boolean'||!filters||typeof filters!=='object'||Array.isArray(filters))throw new HttpError(400,'INVALID_QUERY','Use a question up to 800 characters, limit 1-10 and valid filters')
  const enums={provider:DISCOVERY_PROVIDERS,workplaceType:['remote','hybrid','onsite','unknown'],roleCategory:ROLE_CATEGORIES,experienceLevel:EXPERIENCE_LEVELS,employmentType:EMPLOYMENT_TYPES,locationEligibility:['india','india_remote','other','unknown']}
  const allowed=[...Object.keys(enums),'roleCategories','location','company','companySourceId','remote','minExperienceYears','maxExperienceYears','fetchedWithinDays']
  for(const [name,value] of Object.entries(filters)){
    if(!allowed.includes(name))throw new HttpError(400,'INVALID_QUERY','Unsupported filter')
    if(value===null)continue
    if(name==='roleCategories'){if(!Array.isArray(value)||!value.length||value.length>8||new Set(value).size!==value.length||value.some(v=>!ROLE_CATEGORIES.includes(v)))throw new HttpError(400,'INVALID_QUERY','Invalid role alternatives');continue}
    if(enums[name]&&!enums[name].includes(value)||['location','company','companySourceId'].includes(name)&&(typeof value!=='string'||!value.trim()||value.length>100)||name==='remote'&&typeof value!=='boolean'||['minExperienceYears','maxExperienceYears','fetchedWithinDays'].includes(name)&&(!Number.isInteger(value)||value<0||value>(name==='fetchedWithinDays'?365:40)))throw new HttpError(400,'INVALID_QUERY','Invalid filter value')
  }
  // Excluded terms do not become positive ranking preferences. Preserve "no experience".
  const positive=query.replace(/\b(?:not|no|excluding|except|avoid)\s+(?:(?:in|from)\s+)?india\b/gi,' ').replace(/\bnon[ -]internship\b/gi,' ').replace(/\b(?:not|no|exclude|excluding|avoid|without)\s+(?:(?:looking for|interested in|any|a|an|the)\s+)?(?:internships?|junior|senior|backend|frontend|full[ -]?stack|remote|python|react(?:\.js)?|node(?:\.js)?|java|typescript|c\+\+|c#)\b/gi,' ')
  if(!/[\p{L}\p{N}]/u.test(positive))throw new HttpError(400,'INVALID_QUERY','Add positive search terms in addition to exclusions')
  const inferred={}
  const company=companyIntent(positive,employers)
  if(company)inferred.company=company
  if(/\b(?:not|no|excluding|except|avoid)\s+(?:(?:in|from)\s+)?india\b/i.test(query))inferred.excludeIndia=true
  if(/\b(?:not|no|exclude|avoid)\s+(?:(?:looking for|interested in|a|an|any)\s+)?intern(?:ship)?s?\b/i.test(query))inferred.excludeInternships=true
  if(/\b(?:not|no|exclude|avoid)\s+(?:(?:looking for|interested in|any)\s+)?(?:senior|staff|principal|managerial)\b/i.test(query))inferred.excludeSenior=true

  if(/\b(?:freshers?|(?:fresh|recent|new) graduates?|entry[ -]level|new grads?|graduate|no (?:professional )?experience|zero (?:years? of |professional )?experience|minimal (?:professional )?experience)\b/i.test(positive)){inferred.experienceLevel='entry_level';inferred.maxExperienceYears=0}
  else if(/\bjunior\b/i.test(positive)){inferred.experienceLevel='junior';inferred.maxExperienceYears=2}
  if(/\bintern(?:ship)?s?\b/i.test(positive))inferred.employmentType='internship'
  // Geography and workplace are independent constraints, regardless of word order.
  const remote=/\bremote\b|\bwork[ -]from[ -]home\b|\bwfh\b/i.test(positive)
  if(/\bindia(?:n)?\b/i.test(positive))inferred.locationEligibility='india'
  if(remote){inferred.remote=true;inferred.workplaceType='remote'}
  if(/\bhybrid\b/i.test(positive)){inferred.workplaceType='hybrid';inferred.remote=false}
  if(/\bon[ -]?site\b/i.test(positive)){inferred.workplaceType='onsite';inferred.remote=false}
  if(remote&&inferred.locationEligibility==='india')inferred.locationEligibility='india_remote'
  const city=positive.match(/\b(?:in|at)\s+(bengaluru|bangalore|noida|hyderabad|pune|chennai|mumbai|delhi|gurugram|gurgaon)\b/i)
  if(city){inferred.location=city[1];inferred.locationEligibility=remote?'india_remote':'india'}
  if(/\b(?:not|no|avoid)\s+remote\b/i.test(query))inferred.remote=false
  const numeric=positive.replace(/\b(zero|one|two)\b/gi,w=>({zero:'0',one:'1',two:'2'}[w.toLowerCase()]))
  const max=numeric.match(/\b(?:at most|up to|maximum|max)\s+(\d{1,2})\s+years?\b/i)
  if(max)inferred.maxExperienceYears=Number(max[1])
  const range=numeric.match(/\b(\d{1,2})\s*(?:[-\u2013\u2014]|to)\s*(\d{1,2})\s+years?\b/i)
  if(range){inferred.minExperienceYears=Number(range[1]);inferred.maxExperienceYears=Number(range[2])}
  if(/\b0\s+years?\s+(?:of\s+)?(?:professional\s+)?experience\b/i.test(numeric)){inferred.experienceLevel='entry_level';inferred.maxExperienceYears=0}
  if(/\b(?:today|last 24 hours)\b/i.test(positive))inferred.fetchedWithinDays=1
  const strict={...inferred,...filters}
  // An explicit experience selection replaces inferred experience AND its inferred numeric cap.
  if(Object.hasOwn(filters,'experienceLevel'))for(const k of ['minExperienceYears','maxExperienceYears'])if(!Object.hasOwn(filters,k))delete strict[k]
  if(Object.hasOwn(filters,'workplaceType')&&!Object.hasOwn(filters,'remote'))delete strict.remote
  if(Object.hasOwn(filters,'remote')&&!Object.hasOwn(filters,'workplaceType'))delete strict.workplaceType
  // Derived India-remote is a conjunction, not an extra independent geography filter.
  if((Object.hasOwn(filters,'remote')||Object.hasOwn(filters,'workplaceType'))&&!Object.hasOwn(filters,'locationEligibility')&&inferred.locationEligibility==='india_remote')strict.locationEligibility='india'
  if(Object.hasOwn(filters,'locationEligibility'))delete strict.excludeIndia
  if(Object.hasOwn(filters,'experienceLevel'))delete strict.excludeSenior
  if(filters.employmentType==='internship'||filters.experienceLevel==='internship')delete strict.excludeInternships
  for(const key of Object.keys(strict))if(strict[key]===null)delete strict[key]
  const patterns={backend:/\bback[ -]?end\b/i,frontend:/\bfront[ -]?end\b/i,full_stack:/\bfull[ -]?stack\b/i,qa:/\bqa\b|\bquality (?:assurance|engineering|engineers?)\b|\bsoftware test(?:ing|ers?)?\b|\bsdet\b|\btest engineers?\b/i,devops:/\bdevops\b|\bsite reliability\b/i,ai_ml:/\bmachine learning\b|\bartificial intelligence\b|\bai(?:\/ml)?\b|\bgen[ -]?ai\b|\bgenerative ai\b|\bllms?\b|\brag\b/i,data:/\bdata engineer(?:ing|s)?\b/i}
  const roles=Object.entries(patterns).filter(([,pattern])=>pattern.test(positive)).map(([name])=>name)
  // General software intent spans software specializations, but does not erase a more specific QA/backend request.
  if(!roles.length&&/\bsoftware (?:engineer(?:ing|s)?|develop(?:er|ment|ers)|jobs?|roles?|opportunities)\b|\bdevelopers? (?:jobs?|roles?|opportunities)\b/i.test(positive))roles.push('software','backend','frontend','full_stack')
  if(Object.hasOwn(filters,'roleCategory')&&Object.hasOwn(filters,'roleCategories'))throw new HttpError(400,'INVALID_QUERY','Choose a single role or role alternatives')
  if(!Object.hasOwn(filters,'roleCategory')&&!Object.hasOwn(filters,'roleCategories')){
    if(roles.length===1)strict.roleCategory=roles[0]
    else if(roles.length)strict.roleCategories=roles
  }
  if(strict.minExperienceYears!==undefined&&strict.maxExperienceYears!==undefined&&strict.minExperienceYears>strict.maxExperienceYears)throw new HttpError(400,'INVALID_QUERY','Experience range is reversed')
  if(['minExperienceYears','maxExperienceYears'].some(k=>strict[k]!==undefined&&(strict[k]<0||strict[k]>40)))throw new HttpError(400,'INVALID_QUERY','Experience range must be within 0-40 years')
  const role=roles[0]||null
  const skills=skillsIn(positive),words=technicalText(positive).match(/[a-z][a-z0-9]{1,30}/g)||[]
  const stop=new Set('the and for with using from in of a an roles role jobs job opportunities developer engineer engineering software professional experience requiring minimal entry level junior graduate internships internship new fresher no years at most maximum up to remote india today'.split(' '))
  const keywords=[...new Set([...skills.flatMap(s=>s==='PostgreSQL'?['postgresql','postgres']:s==='Node.js'?['nodejs','node']:s==='React'?['react','reactjs']:[technicalText(s)]),...(role?[role.replace('_',' ')]:[]),...words.filter(w=>!stop.has(w))])].slice(0,16)
  return {question:query.trim(),semanticQuery:positive.replace(/\s+/g,' ').trim(),strict,preferences:{role,roles,skills},keywords,keywordQuery:keywords.join(' OR '),limit,useResume,explicitFilters:{...filters}}
}
