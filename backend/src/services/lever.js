import {createHash} from 'node:crypto'
import {htmlToText,classifyRole,classifyExperience,classifyLocation} from '../utils/jobDocument.js'
import {createProviderTransport,ProviderError,providerMessages} from './providerTransport.js'

const tokenPattern=/^[a-zA-Z0-9_-]{1,80}$/
const idPattern=/^[a-zA-Z0-9_-]{1,128}$/
const jobHosts=Object.freeze({global:'jobs.lever.co',eu:'jobs.eu.lever.co'})
const apiHosts=Object.freeze({global:'api.lever.co',eu:'api.eu.lever.co'})
export function canonicalLeverBoard(source){
  if(!source||!Object.hasOwn(jobHosts,source.region)||typeof source.token!=='string'||!tokenPattern.test(source.token))throw new ProviderError('INVALID_RESPONSE')
  return {provider:'lever',region:source.region,token:source.token,key:`lever:${source.region}:${source.token}`}
}
function strictUrl(value){
  if(typeof value!=='string'||value.length>2000||/[\\%\s]/.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value)||/^https:\/\/[^/?#]*[:@]/i.test(value))throw new ProviderError('INVALID_RESPONSE')
  const url=new URL(value)
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)throw new ProviderError('INVALID_RESPONSE')
  return url
}
export function parseLeverUrl(value){
  try{
    const url=strictUrl(value),region=Object.keys(jobHosts).find(key=>jobHosts[key]===url.hostname)
    const match=url.pathname.match(/^\/([a-zA-Z0-9_-]{1,80})\/?$/)
    return region&&match&&!url.search?canonicalLeverBoard({region,token:match[1]}):null
  }catch{return null}
}
function text(value,limit=1000){
  if(value===undefined||value===null)return ''
  if(typeof value!=='string'||value.length>limit)throw new ProviderError('INVALID_RESPONSE')
  return htmlToText(value)
}
function prose(raw,plain,html){
  const value=raw[plain]
  if(value!==undefined&&value!==null){
    if(typeof value!=='string'||value.length>256*1024)throw new ProviderError('INVALID_RESPONSE')
    // Plain fields are already text: parsing C++ <vector> as HTML loses evidence.
    const clean=value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\r\n?/g,'\n').trim()
    if(clean)return clean
  }
  return text(raw[html],256*1024)
}
export function normalizeLever(raw,source){
  const board=canonicalLeverBoard(source)
  if(!raw||!idPattern.test(raw.id)||typeof raw.id!=='string')throw new ProviderError('INVALID_RESPONSE')
  const title=text(raw.text);if(!title)throw new ProviderError('INVALID_RESPONSE')
  const urls={}
  for(const [key,field,tail] of [['hostedUrl','hostedUrl',''],['applicationUrl','applyUrl','/apply']]){
    if(raw[field]===undefined||raw[field]===null){urls[key]=null;continue}
    const url=strictUrl(raw[field])
    if(url.hostname!==jobHosts[board.region]||url.pathname!==`/${board.token}/${raw.id}${tail}`)throw new ProviderError('INVALID_RESPONSE')
    urls[key]=raw[field] // preserve original tracking query; never request these links
  }
  const categories=raw.categories??{}
  if(typeof categories!=='object'||Array.isArray(categories))throw new ProviderError('INVALID_RESPONSE')
  const primary=text(categories.location),department=text(categories.department),team=text(categories.team),commitment=text(categories.commitment)
  if(categories.allLocations!==undefined&&(!Array.isArray(categories.allLocations)||categories.allLocations.length>100))throw new ProviderError('INVALID_RESPONSE')
  const locations=[...new Set([primary,...(categories.allLocations||[]).map(x=>text(x))].filter(Boolean))]
  const country=typeof raw.country==='string'&&/^[A-Z]{2}$/.test(raw.country)?raw.country:null
  const workplaceType=['on-site','remote','hybrid'].includes(raw.workplaceType)?raw.workplaceType:'unknown'
  const sections=[]
  // Combined description already contains the opening. Use split fields only
  // when combined content is absent; never concatenate both representations.
  const combined=prose(raw,'descriptionPlain','description')
  if(combined)sections.push(combined)
  else sections.push(prose(raw,'openingPlain','opening'),prose(raw,'descriptionBodyPlain','descriptionBody'))
  if(raw.lists!==undefined&&(!Array.isArray(raw.lists)||raw.lists.length>100))throw new ProviderError('INVALID_RESPONSE')
  for(const list of raw.lists||[]){
    if(!list||typeof list!=='object')throw new ProviderError('INVALID_RESPONSE')
    sections.push([text(list.text),text(list.content,256*1024)].filter(Boolean).join('\n'))
  }
  sections.push(prose(raw,'salaryDescriptionPlain','salaryDescription'),prose(raw,'additionalPlain','additional'))
  const description=sections.filter(Boolean).join('\n\n')
  if(!description||description.length>256*1024)throw new ProviderError('INVALID_RESPONSE')
  const employmentType=/^intern(?:ship)?$/i.test(commitment)?'internship':/^full[ -]?time$/i.test(commitment)?'full_time':/^part[ -]?time$/i.test(commitment)?'part_time':/^contract(?:or)?$/i.test(commitment)?'contract':/^temporary$/i.test(commitment)?'temporary':'unknown'
  const location=locations.join(' | '),roleCategory=classifyRole(title,[department,team].filter(Boolean).join(', '))
  // IN is explicit country evidence. Other country codes must not be converted
  // into invented location strings or override an explicit secondary India site.
  const geographicEvidence=[location,...(country==='IN'?['India']:[]),...(workplaceType==='remote'?['Remote']:[])].filter(Boolean).join(' | ')
  let locationEligibility=classifyLocation(geographicEvidence,description)
  if(country&&country!=='IN'&&locationEligibility==='unknown')locationEligibility='other'
  if(country&&country!=='IN'&&['india','india_remote'].includes(locationEligibility)&&!['india','india_remote'].includes(classifyLocation(location,'')))locationEligibility='unknown'
  const employerLabel=text(source.name)||null
  const employer={name:employerLabel,provenance:employerLabel?(source.verifiedEmployer===true?'configured_verified_mapping':'configured_label'):'unknown'}
  const document={title,company:employerLabel,description,location,department,team,employmentType,roleCategory,experienceLevel:classifyExperience(title,description),locationEligibility}
  return {...document,provider:'lever',source:'lever',region:board.region,boardIdentity:board.key,boardToken:board.token,providerJobId:raw.id,
    employer,...urls,url:urls.hostedUrl,postedAt:null,providerUpdatedAt:null,
    locationMetadata:{primary:primary||null,secondary:locations.filter(x=>x!==primary),country,workplaceType},
    documentHash:createHash('sha256').update(JSON.stringify(document)).digest('hex'),
    providerMetadata:{adapterVersion:1,commitment:commitment||null},relevant:roleCategory!=='unknown'&&locationEligibility!=='other'}
}

export function createLever(options={}){
  const {maxRequests=20,maxSourceBytes=16*1024*1024,maxDurationMs=60000,maxRetainedChars=16*1024*1024,now=Date.now}=options
  for(const [value,max] of [[maxRequests,20],[maxSourceBytes,32*1024*1024],[maxDurationMs,60000],[maxRetainedChars,16*1024*1024]])if(!Number.isSafeInteger(value)||value<1||value>max)throw Error('Invalid Lever source budget')
  const transports=Object.fromEntries(['global','eu'].map(region=>[region,createProviderTransport({...options,provider:'lever',region})]))
  async function one(source,retainedLimit){
    const snapshot={enumerationComplete:false,identityComplete:true,lifecycleAuthoritative:false,identities:[],invalidRecords:0,duplicateIdentities:0,reportedTotal:null,pages:0,terminal:false,bytes:0,truncated:false,transportFailure:null,budgetFailure:null,storageFailure:false,consistencyWarnings:['NON_ATOMIC_PAGINATION']}
    const jobs=[],ids=new Set(),pageSignatures=new Set(),controller=new AbortController(),started=now()
    let retrieved=0,retained=0,board
    const timer=setTimeout(()=>controller.abort(),maxDurationMs)
    const ensureTime=()=>{if(controller.signal.aborted||now()-started>=maxDurationMs)throw new ProviderError('TIMEOUT')}
    const warn=code=>{if(!snapshot.consistencyWarnings.includes(code))snapshot.consistencyWarnings.push(code)}
    try{
      board=canonicalLeverBoard(source)
      for(let page=0;page<maxRequests;page++){
        ensureTime()
        const remaining=maxSourceBytes-snapshot.bytes
        if(remaining<=0)throw new ProviderError('CAPACITY')
        const endpoint=`https://${apiHosts[board.region]}/v0/postings/${board.token}?mode=json&skip=${page*100}&limit=100`
        const {payload,bytes}=await transports[board.region].json(endpoint,{signal:controller.signal,maxBytes:Math.min(remaining,options.maxBytes??32*1024*1024)})
        snapshot.pages++;snapshot.bytes+=bytes;ensureTime()
        if(!Array.isArray(payload)||payload.length>100)throw new ProviderError('INVALID_RESPONSE')
        retrieved+=payload.length
        // Identity collection precedes normalization and relevance filtering.
        const unique=[]
        for(const item of payload){
          if(typeof item?.id!=='string'||!idPattern.test(item.id)){snapshot.identityComplete=false;unique.push(item)}
          else if(ids.has(item.id)){snapshot.duplicateIdentities++;warn('DUPLICATE_IDENTITIES')}
          else {ids.add(item.id);unique.push(item)}
        }
        snapshot.identities=[...ids]
        const signature=createHash('sha256').update(JSON.stringify(payload.map(x=>x?.id??null))).digest('hex')
        if(payload.length&&pageSignatures.has(signature)){warn('REPEATED_PAGE');throw new ProviderError('INVALID_RESPONSE')}
        pageSignatures.add(signature)
        for(const raw of unique){
          ensureTime()
          let job;try{job=normalizeLever(raw,source)}catch{snapshot.invalidRecords++;warn('INVALID_RECORDS');continue}
          if(job.relevant){
            const characters=JSON.stringify(job).length
            if(retained+characters>retainedLimit)throw new ProviderError('CAPACITY')
            retained+=characters;jobs.push(job)
          }
        }
        ensureTime()
        if(payload.length<100){snapshot.terminal=true;snapshot.enumerationComplete=true;break}
      }
      if(!snapshot.terminal)throw new ProviderError('CAPACITY')
      return {provider:'lever',region:board.region,boardIdentity:board.key,company:source.name??null,token:board.token,status:retrieved?'success':'empty',retrieved,validRecords:retrieved-snapshot.invalidRecords-snapshot.duplicateIdentities,invalid:snapshot.invalidRecords,jobs,snapshot}
    }catch(error){
      const code=Object.hasOwn(providerMessages,error.code)?error.code:'INVALID_RESPONSE'
      if(['CAPACITY','TOO_LARGE'].includes(code)){snapshot.truncated=true;snapshot.budgetFailure=code}else snapshot.transportFailure=code
      if(code==='TIMEOUT'&&(controller.signal.aborted||now()-started>=maxDurationMs))snapshot.budgetFailure='DURATION'
      snapshot.enumerationComplete=false;warn(code)
      return {provider:'lever',region:board?.region??null,boardIdentity:board?.key??null,company:source?.name??null,token:source?.token??null,status:'failed',retrieved,invalid:snapshot.invalidRecords,jobs:[],error:{code,message:providerMessages[code]},snapshot}
    }finally{clearTimeout(timer)}
  }
  async function retrieve(sources){
    if(!Array.isArray(sources)||sources.length>25)throw new ProviderError('TOO_LARGE')
    const results=[];let retained=0
    for(const source of sources){
      const result=await one(source,maxRetainedChars-retained)
      retained+=result.jobs.reduce((count,job)=>count+JSON.stringify(job).length,0)
      results.push(result)
    }
    return results
  }
  return {provider:'lever',parseSupportedUrl:parseLeverUrl,canonicalBoard:canonicalLeverBoard,normalize:normalizeLever,validateBoard:async source=>(await retrieve([source]))[0],retrieve}
}
