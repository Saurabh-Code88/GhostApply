import {createHash} from 'node:crypto'
import {htmlToText,classifyRole,classifyExperience,classifyLocation} from '../utils/jobDocument.js'
import {createProviderTransport,ProviderError,providerMessages} from './providerTransport.js'

const tokenPattern=/^[a-zA-Z0-9_-]{1,80}$/
const idPattern=/^[a-zA-Z0-9_-]{1,128}$/
const workplaceTypes={Remote:'remote',Hybrid:'hybrid',OnSite:'on-site'}
const employmentTypes={FullTime:'full_time',PartTime:'part_time',Intern:'internship',Contract:'contract',Temporary:'temporary'}
export function canonicalAshbyBoard(source){
  if(!source||typeof source.token!=='string'||!tokenPattern.test(source.token)||source.region!==undefined&&source.region!=='global')throw new ProviderError('INVALID_RESPONSE')
  return {provider:'ashby',region:'global',token:source.token,key:`ashby:global:${source.token}`}
}
function strictUrl(value){
  if(typeof value!=='string'||value.length>2000||/[\\%\s]/.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value)||/^https:\/\/[^/?#]*[:@]/i.test(value))throw new ProviderError('INVALID_RESPONSE')
  const url=new URL(value)
  if(url.protocol!=='https:'||url.hostname!=='jobs.ashbyhq.com'||url.username||url.password||url.port||url.hash)throw new ProviderError('INVALID_RESPONSE')
  return url
}
export function parseAshbyUrl(value){
  try{
    const url=strictUrl(value),match=url.pathname.match(/^\/([a-zA-Z0-9_-]{1,80})\/?$/)
    return match&&!url.search?canonicalAshbyBoard({token:match[1]}):null
  }catch{return null}
}
function text(value,limit=1000){
  if(value===undefined||value===null)return ''
  if(typeof value!=='string'||value.length>limit)throw new ProviderError('INVALID_RESPONSE')
  return htmlToText(value)
}
function identity(raw,source){
  const board=canonicalAshbyBoard(source)
  let hostedUrl=null,urlId=null
  if(raw?.jobUrl!==undefined&&raw.jobUrl!==null){
    const url=strictUrl(raw.jobUrl),match=url.pathname.match(/^\/([a-zA-Z0-9_-]{1,80})\/([a-zA-Z0-9_-]{1,128})$/)
    if(!match||match[1]!==board.token)throw new ProviderError('INVALID_RESPONSE')
    hostedUrl=raw.jobUrl;urlId=match[2]
  }
  // The public documentation does not guarantee an id field. Preserve one if
  // supplied; otherwise use the supported hosted URL's opaque posting segment.
  const supplied=raw?.id!==undefined&&raw.id!==null
  if(supplied&&(typeof raw.id!=='string'||!idPattern.test(raw.id)||urlId&&raw.id!==urlId))throw new ProviderError('INVALID_RESPONSE')
  const id=supplied?raw.id:urlId
  if(!id)throw new ProviderError('INVALID_RESPONSE')
  return {id,hostedUrl,provenance:supplied?'provider_id':'hosted_url_path'}
}
function address(value){
  if(value===undefined||value===null)return null
  if(typeof value!=='object'||Array.isArray(value))throw new ProviderError('INVALID_RESPONSE')
  const result=Object.fromEntries(['addressLocality','addressRegion','addressCountry'].map(key=>[key,text(value[key])||null]))
  return Object.values(result).some(Boolean)?result:null
}
const indiaCountry=value=>typeof value==='string'&&/^(?:IN|IND|India)$/i.test(value.trim())
function date(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return null
  const [year,month,day]=value.slice(0,10).split('-').map(Number),days=[31,year%4===0&&(year%100!==0||year%400===0)?29:28,31,30,31,30,31,31,30,31,30,31]
  return month>=1&&month<=12&&day>=1&&day<=days[month-1]?new Date(value):null
}
export function normalizeAshby(raw,source){
  const board=canonicalAshbyBoard(source),posting=identity(raw,source)
  if(raw.isListed!==true)throw new ProviderError('INVALID_RESPONSE')
  const title=text(raw.title),department=text(raw.department),team=text(raw.team),primary=text(raw.location)
  if(!title)throw new ProviderError('INVALID_RESPONSE')
  let description
  if(raw.descriptionPlain!==undefined&&raw.descriptionPlain!==null){
    if(typeof raw.descriptionPlain!=='string'||raw.descriptionPlain.length>256*1024)throw new ProviderError('INVALID_RESPONSE')
    description=raw.descriptionPlain.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\r\n?/g,'\n').trim()
  }
  if(!description)description=text(raw.descriptionHtml,256*1024)
  if(!description||description.length>256*1024)throw new ProviderError('INVALID_RESPONSE')
  if(raw.address!==undefined&&raw.address!==null&&(typeof raw.address!=='object'||Array.isArray(raw.address)))throw new ProviderError('INVALID_RESPONSE')
  const primaryAddress=address(raw.address?.postalAddress)
  if(raw.secondaryLocations!==undefined&&(!Array.isArray(raw.secondaryLocations)||raw.secondaryLocations.length>100))throw new ProviderError('INVALID_RESPONSE')
  const secondary=[];const seen=new Set()
  for(const value of raw.secondaryLocations||[]){
    if(!value||typeof value!=='object'||Array.isArray(value))throw new ProviderError('INVALID_RESPONSE')
    const entry={location:text(value.location)||null,address:address(value.address)},key=JSON.stringify(entry)
    if(!seen.has(key)){secondary.push(entry);seen.add(key)}
  }
  const workplaceType=Object.hasOwn(workplaceTypes,raw.workplaceType)?workplaceTypes[raw.workplaceType]:'unknown'
  // isRemote includes Hybrid in Ashby. It is evidence, never a fallback that
  // silently turns an unknown/hybrid workplace into fully remote employment.
  const isRemote=typeof raw.isRemote==='boolean'?raw.isRemote:null
  const locations=[...new Set([primary,...secondary.map(value=>value.location)].filter(Boolean))]
  const location=locations.join(' | ')
  const addresses=[primaryAddress,...secondary.map(value=>value.address)].filter(Boolean)
  const countries=[...new Set(addresses.map(value=>value.addressCountry).filter(Boolean))]
  const geographicParts=[location,...addresses.flatMap(value=>[value.addressLocality,value.addressRegion,value.addressCountry]).filter(Boolean)]
  if(countries.some(indiaCountry))geographicParts.push('India')
  // Explicit Hybrid/OnSite overrides generic remote availability/location labels.
  const geographicLocation=geographicParts.join(' | ')
  let evidence=geographicLocation
  if(workplaceType==='remote')evidence+=' | Remote'
  else if(['hybrid','on-site'].includes(workplaceType))evidence=evidence.replace(/\bremote\b/gi,'')
  let locationEligibility=classifyLocation(evidence,description)
  if(['hybrid','on-site'].includes(workplaceType)&&locationEligibility==='india_remote')locationEligibility='india'
  if(workplaceType==='unknown'&&locationEligibility==='india_remote')locationEligibility='unknown'
  const hasIndiaSite=countries.some(indiaCountry)||['india','india_remote'].includes(classifyLocation(geographicLocation,''))
  if(countries.length&&!countries.some(indiaCountry)&&!hasIndiaSite)locationEligibility=workplaceType==='remote'&&classifyLocation('Remote',description)==='india_remote'?'unknown':'other'
  const commitment=text(raw.employmentType),employmentType=Object.hasOwn(employmentTypes,commitment)?employmentTypes[commitment]:'unknown'
  const employerLabel=text(source.name)||null,employer={name:employerLabel,provenance:employerLabel?(source.verifiedEmployer===true?'configured_verified_mapping':'configured_label'):'unknown'}
  let applicationUrl=null
  if(raw.applyUrl!==undefined&&raw.applyUrl!==null){
    const url=strictUrl(raw.applyUrl)
    if(![`/${board.token}/${posting.id}/application`,`/${board.token}/${posting.id}/apply`].includes(url.pathname))throw new ProviderError('INVALID_RESPONSE')
    applicationUrl=raw.applyUrl
  }
  const document={title,company:employerLabel,description,location,department,team,employmentType,roleCategory:classifyRole(title,[department,team].filter(Boolean).join(', ')),experienceLevel:classifyExperience(title,description),locationEligibility}
  return {...document,provider:'ashby',source:'ashby',region:'global',boardIdentity:board.key,boardToken:board.token,providerJobId:posting.id,employer,
    hostedUrl:posting.hostedUrl,applicationUrl,url:posting.hostedUrl,postedAt:date(raw.publishedAt),providerUpdatedAt:null,
    locationMetadata:{primary:primary||null,secondary:secondary.map(value=>value.location).filter(Boolean),country:primaryAddress?.addressCountry??null,workplaceType,primaryAddress,secondaryAddresses:secondary},
    documentHash:createHash('sha256').update(JSON.stringify(document)).digest('hex'),
    providerMetadata:{adapterVersion:1,employmentType:commitment||null,isRemote,isListed:true,identityProvenance:posting.provenance,publishedAtSemantics:'last_published'},
    relevant:classifyRole(title,[department,team].filter(Boolean).join(', '))!=='unknown'&&locationEligibility!=='other'}
}

export function createAshby(options={}){
  const {maxSourceBytes=16*1024*1024,maxDurationMs=30000,maxRetainedChars=16*1024*1024,maxRecords=10000,now=Date.now}=options
  for(const [value,max] of [[maxSourceBytes,32*1024*1024],[maxDurationMs,60000],[maxRetainedChars,16*1024*1024],[maxRecords,10000]])if(!Number.isSafeInteger(value)||value<1||value>max)throw Error('Invalid Ashby source budget')
  const transport=createProviderTransport({...options,provider:'ashby',region:'global'})
  async function one(source,retainedLimit){
    const snapshot={enumerationComplete:false,identityComplete:true,lifecycleAuthoritative:false,identities:[],listedIdentities:[],invalidRecords:0,duplicateIdentities:0,unlistedRecords:0,unknownVisibilityRecords:0,reportedTotal:null,pages:0,terminal:false,bytes:0,truncated:false,transportFailure:null,budgetFailure:null,storageFailure:false,consistencyWarnings:[]}
    const warn=code=>{if(!snapshot.consistencyWarnings.includes(code))snapshot.consistencyWarnings.push(code)}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),maxDurationMs),started=now()
    const ensureTime=()=>{if(controller.signal.aborted||now()-started>=maxDurationMs)throw new ProviderError('TIMEOUT')}
    let board,retrieved=0,retained=0
    try{
      board=canonicalAshbyBoard(source);ensureTime()
      const {payload,bytes}=await transport.json(`https://api.ashbyhq.com/posting-api/job-board/${board.token}?includeCompensation=false`,{signal:controller.signal,maxBytes:Math.min(maxSourceBytes,options.maxBytes??32*1024*1024)})
      snapshot.pages=1;snapshot.bytes=bytes;ensureTime()
      if(!payload||payload.apiVersion!=='1'||!Array.isArray(payload.jobs))throw new ProviderError('INVALID_RESPONSE')
      if(payload.jobs.length>maxRecords)throw new ProviderError('CAPACITY')
      retrieved=payload.jobs.length
      const entries=new Map()
      for(const raw of payload.jobs){
        ensureTime()
        let posting;try{posting=identity(raw,source)}catch{snapshot.identityComplete=false;snapshot.invalidRecords++;warn('INVALID_IDENTITIES');continue}
        const visibility=typeof raw.isListed==='boolean'?raw.isListed:null
        if(visibility===false)snapshot.unlistedRecords++
        if(visibility===null){snapshot.unknownVisibilityRecords++;snapshot.invalidRecords++;warn('UNKNOWN_VISIBILITY')}
        if(entries.has(posting.id)){
          snapshot.duplicateIdentities++;warn('DUPLICATE_IDENTITIES')
          const entry=entries.get(posting.id)
          if(entry.visibility!==visibility){entry.conflict=true;warn('CONFLICTING_VISIBILITY')}
        }else {entries.set(posting.id,{raw,visibility,conflict:false});snapshot.identities.push(posting.id)}
      }
      snapshot.identities=[...entries.keys()]
      snapshot.listedIdentities=[...entries].filter(([,value])=>value.visibility===true&&!value.conflict).map(([key])=>key)
      const jobs=[]
      for(const entry of entries.values()){
        ensureTime()
        if(entry.visibility!==true||entry.conflict)continue
        let job;try{job=normalizeAshby(entry.raw,source)}catch{snapshot.invalidRecords++;warn('INVALID_RECORDS');continue}
        if(job.relevant){
          const characters=JSON.stringify(job).length
          if(retained+characters>retainedLimit)throw new ProviderError('CAPACITY')
          retained+=characters;jobs.push(job)
        }
      }
      ensureTime();snapshot.enumerationComplete=true;snapshot.terminal=true
      return {provider:'ashby',region:'global',boardIdentity:board.key,company:source.name??null,token:board.token,status:retrieved?'success':'empty',retrieved,invalid:snapshot.invalidRecords,jobs,snapshot}
    }catch(error){
      const code=Object.hasOwn(providerMessages,error.code)?error.code:'INVALID_RESPONSE'
      if(['CAPACITY','TOO_LARGE'].includes(code)){snapshot.truncated=true;snapshot.budgetFailure=code}else snapshot.transportFailure=code
      if(code==='TIMEOUT'&&(controller.signal.aborted||now()-started>=maxDurationMs))snapshot.budgetFailure='DURATION'
      warn(code)
      return {provider:'ashby',region:board?.region??null,boardIdentity:board?.key??null,company:source?.name??null,token:source?.token??null,status:'failed',retrieved,invalid:snapshot.invalidRecords,jobs:[],error:{code,message:providerMessages[code]},snapshot}
    }finally{clearTimeout(timer)}
  }
  async function retrieve(sources){
    if(!Array.isArray(sources)||sources.length>25)throw new ProviderError('TOO_LARGE')
    const results=[];let retained=0
    for(const source of sources){const result=await one(source,maxRetainedChars-retained);retained+=result.jobs.reduce((sum,job)=>sum+JSON.stringify(job).length,0);results.push(result)}
    return results
  }
  return {provider:'ashby',parseSupportedUrl:parseAshbyUrl,canonicalBoard:canonicalAshbyBoard,normalize:normalizeAshby,validateBoard:async source=>(await retrieve([source]))[0],retrieve}
}
