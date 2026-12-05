import {createProviderTransport,ProviderError,providerMessages} from './providerTransport.js'
import {normalizePublicJob,emptySnapshot} from './publicJobs.js'
export function parseSmartRecruitersUrl(value){try{
 if(typeof value!=='string'||/[\\%\s]/.test(value)||/^https:\/\/[^/?#]*[:@]/i.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value))return null
 const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash)return null
 const m=['careers.smartrecruiters.com','jobs.smartrecruiters.com','www.smartrecruiters.com'].includes(u.hostname)?u.pathname.match(/^\/([a-zA-Z0-9_-]{1,80})\/?$/):u.hostname==='api.smartrecruiters.com'?u.pathname.match(/^\/v1\/companies\/([a-zA-Z0-9_-]{1,80})\/postings\/?$/):null
 if(!m)return null;const token=m[1].toLowerCase();return {provider:'smartrecruiters',region:'global',token,key:'smartrecruiters:global:'+token}
 }catch{return null}}
export function createSmartRecruiters(options={}){
 const maxRequests=options.maxRequests??30,maxPages=options.maxPages??5,maxSourceBytes=options.maxSourceBytes??8*1024*1024,maxDurationMs=options.maxDurationMs??60000
 if(!Number.isInteger(maxRequests)||maxRequests<1||maxRequests>100||!Number.isInteger(maxPages)||maxPages<1||maxPages>20||maxDurationMs<1||maxDurationMs>60000||maxSourceBytes<1||maxSourceBytes>32*1024*1024)throw Error('Invalid SmartRecruiters budgets')
 const transport=createProviderTransport({...options,provider:'smartrecruiters',region:'global'})
 async function one(source){const snapshot=emptySnapshot(),jobs=[],entries=new Map();let retrieved=0,requests=0,board
  const timer=AbortSignal.timeout(maxDurationMs),signal=options.sourceSignal?AbortSignal.any([options.sourceSignal,timer]):timer
  const json=async path=>{if(++requests>maxRequests)throw new ProviderError('CAPACITY');const r=await transport.json('https://api.smartrecruiters.com/v1/companies/'+board.token+'/postings'+path,{signal,maxBytes:Math.min(options.maxBytes??32*1024*1024,maxSourceBytes-snapshot.bytes)});snapshot.bytes+=r.bytes;return r.payload}
  try{
   board=parseSmartRecruitersUrl('https://careers.smartrecruiters.com/'+(source.token??source.boardtoken));if(!board)throw new ProviderError('INVALID_RESPONSE')
   let total=null
   for(let page=0;page<maxPages;page++){
    const data=await json('?limit=100&offset='+page*100);snapshot.pages++
    if(!data||!Array.isArray(data.content)||data.content.length>100||!Number.isSafeInteger(data.totalFound)||data.totalFound<0)throw new ProviderError('INVALID_RESPONSE')
    if(total!==null&&data.totalFound!==total)snapshot.consistencyWarnings.push('CHANGING_TOTAL');total=data.totalFound
    retrieved+=data.content.length
    for(const raw of data.content){const id=raw?.id;if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id)){snapshot.invalidRecords++;snapshot.identityComplete=false;continue}if(entries.has(id)){snapshot.duplicateIdentities++;snapshot.consistencyWarnings.push('DUPLICATE_IDENTITIES')}else{entries.set(id,raw);snapshot.identities.push(id)}}
    if(data.content.length<100||entries.size>=total){snapshot.enumerationComplete=entries.size===total;break}
   }
   snapshot.reportedTotal=total
   if(!snapshot.enumerationComplete){snapshot.truncated=true;snapshot.consistencyWarnings.push('NON_COMPLETE_ENUMERATION')}
   snapshot.consistencyWarnings.push('NON_ATOMIC_PAGINATION')
   for(const [id,summary] of entries){
    // List identity collection precedes relevance filtering. Skip expensive detail
    // reads for explicitly foreign or nonengineering summaries.
    const country=String(summary.location?.country??'').toUpperCase()
    if(country&&country!=='IN')continue
    if(reviewSummary(summary)==='unknown')continue
    const raw=await json('/'+id);if(raw?.id!==id||raw.active===false||!raw.jobAd?.sections)throw new ProviderError('INVALID_RESPONSE')
    const sections=raw.jobAd.sections,description=Object.values(sections).map(s=>s&&typeof s.text==='string'?(s.title?s.title+'\n':'')+s.text:'').filter(Boolean).join('\n\n')
    try{const job=normalizePublicJob({id,title:raw.name,description,company:raw.company?.name,department:raw.department?.label,location:[raw.location?.city,raw.location?.region,raw.location?.country].filter(Boolean).join(', ').replace(/\bIN\b/g,'India'),country:raw.location?.country,workplaceType:raw.location?.remote===true?'remote':'unknown',employmentType:raw.typeOfEmployment?.label,postedAt:raw.releasedDate,hostedUrl:raw.jobAdUrl??raw.applyUrl,applicationUrl:raw.applyUrl}, {...source,...board});if(job.relevant)jobs.push(job)}catch{snapshot.invalidRecords++}
   }
   return {status:retrieved?'success':'empty',retrieved,invalid:snapshot.invalidRecords,jobs,snapshot}
  }catch(error){const code=Object.hasOwn(providerMessages,error.code)?error.code:'INVALID_RESPONSE';if(['CAPACITY','TOO_LARGE'].includes(code)){snapshot.truncated=true;snapshot.budgetFailure=code}else snapshot.transportFailure=code
   // Budgeted valid subset is explicit partial evidence; never closes vacancies.
   return {status:jobs.length?'success':'failed',retrieved,invalid:snapshot.invalidRecords,jobs,error:{code,message:providerMessages[code]},snapshot}
  }
 }
 return {provider:'smartrecruiters',parseSupportedUrl:parseSmartRecruitersUrl,retrieve:async sources=>{const out=[];for(const s of sources)out.push(await one(s));return out}}
}
import {reviewRole} from './jobEligibility.js'
const reviewSummary=raw=>reviewRole({title:raw?.name??'',department:raw?.department?.label??raw?.function?.label??''})
