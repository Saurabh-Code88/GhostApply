import {createHash} from 'node:crypto'
import {createCareerTransport,publicCareerUrl} from './careerTransport.js'
import {extractCareerPage} from './careerExtraction.js'
import {normalizePublicJob,emptySnapshot} from './publicJobs.js'
export const customIdentity=url=>{const value=publicCareerUrl(url).href,token=createHash('sha256').update(value).digest('hex').slice(0,40);return {provider:'custom',region:'global',token,key:'custom:global:'+token,sourceUrl:value}}
export function normalizeStructuredJob(raw,source){
 const location=[raw.jobLocation].flat().filter(Boolean),addresses=location.map(l=>l.address??l),countries=addresses.map(a=>typeof a.addressCountry==='string'?a.addressCountry:a.addressCountry?.name).filter(Boolean)
 const remote=raw.jobLocationType==='TELECOMMUTE',allowed=[raw.applicantLocationRequirements].flat().filter(Boolean).map(a=>a.name??a.addressCountry).filter(v=>typeof v==='string')
 const readable=addresses.map(a=>typeof a==='string'?a:[a.addressLocality,a.addressRegion,typeof a.addressCountry==='string'?a.addressCountry:a.addressCountry?.name].filter(Boolean).join(', ')).filter(Boolean)
 if(!readable.length&&allowed.length)readable.push(allowed.join(', '));if(remote)readable.push('Remote')
 const hosted=raw.url?new URL(raw.url,source.sourceurl??source.sourceUrl).href:null
 if(!hosted)throw Error('MISSING_LISTING_URL')
 const id=typeof raw.identifier?.value==='string'?raw.identifier.value:createHash('sha256').update(hosted).digest('hex')
 const job=normalizePublicJob({id,title:raw.title,description:raw.description,company:raw.hiringOrganization?.name,location:readable.join(' | '),country:countries[0]??null,workplaceType:remote?'remote':'unknown',employmentType:[raw.employmentType].flat().filter(v=>typeof v==='string').join(' '),postedAt:raw.datePosted,hostedUrl:hosted,applicationUrl:typeof raw.applicationUrl==='string'?new URL(raw.applicationUrl,hosted).href:null},{...source,provider:'custom'})
 if(raw.validThrough&&Number.isFinite(Date.parse(raw.validThrough))&&Date.parse(raw.validThrough)<Date.now())job.relevant=false
 if(raw.applicationMethod)job.providerMetadata.applicationMethod=raw.applicationMethod
 return job
}
export function createCustomCareers(options={}){return {provider:'custom',parseSupportedUrl:()=>null,retrieve:async sources=>{
 const out=[]
 for(const source of sources){const snapshot=emptySnapshot(),jobs=[],transport=createCareerTransport({...options,signal:options.sourceSignal});let retrieved=0
  try{const url=source.sourceurl??source.sourceUrl;if(customIdentity(url).token!==(source.token??source.boardtoken))throw Error('INVALID_SOURCE')
   const page=await transport.page(url),extracted=extractCareerPage(page.text,page.url);retrieved=extracted.jobs.length
   if(!retrieved)throw Object.assign(Error(),{code:'UNSUPPORTED_CAREER_PAGE'})
   const seen=new Set()
   for(const {raw,method} of extracted.jobs){try{const job=normalizeStructuredJob(raw,{...source,sourceUrl:page.url});if(seen.has(job.providerJobId)){snapshot.duplicateIdentities++;continue}seen.add(job.providerJobId);snapshot.identities.push(job.providerJobId);job.providerMetadata.extractionMethod=method;if(job.relevant)jobs.push(job)}catch{snapshot.invalidRecords++;snapshot.identityComplete=false}}
   snapshot.pages=1;snapshot.bytes=transport.stats().bytes;snapshot.enumerationComplete=!extracted.truncated;snapshot.truncated=extracted.truncated;snapshot.consistencyWarnings.push('PAGE_ONLY_SNAPSHOT','NO_LIFECYCLE_AUTHORITY')
   out.push({status:'success',retrieved,invalid:snapshot.invalidRecords,jobs,snapshot})
  }catch(error){snapshot.transportFailure=error.code??'INVALID_RESPONSE';out.push({status:'failed',retrieved,invalid:snapshot.invalidRecords,jobs:[],snapshot,error:{code:error.code??'INVALID_RESPONSE',message:'Public structured job data could not be read; inspect or use a supported board URL'}})}finally{transport.close()}
 }return out
}}}
