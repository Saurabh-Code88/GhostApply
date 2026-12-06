import {createHuntStore} from '../db/hunts.js'
import {createHuntProviders} from './huntProviders.js'
import {greenhouseBoards} from '../config/greenhouse.js'
import {HttpError} from '../utils/httpError.js'
import {createCareerResolver} from './careerResolver.js'
import {parseCompanyImport} from './companyImport.js'
import {readFile} from 'node:fs/promises'
const codes=new Set(['TIMEOUT','NETWORK','RATE_LIMITED','HTTP_ERROR','INVALID_RESPONSE','TOO_LARGE','CAPACITY','BUSY','SOURCE_CHANGED','LEASE_LOST','FETCH_IN_PROGRESS','MISSING_PERSISTENCE_EVIDENCE','PROVIDER_CONTRACT','ROBOTS_DENIED','RESTRICTED','UNSUPPORTED_CAREER_PAGE','UNSAFE_URL','REQUEST_BUDGET','UNSUPPORTED_CONTENT'])
const input=()=>new HttpError(400,'INVALID_INPUT','Invalid source or hunt request')
function label(value){if(value===null)return null;if(typeof value!=='string'||!value.trim()||value.length>200||/[\u0000-\u001f<>]/.test(value))throw input();return value.trim()}
function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))throw input()}
export function createHuntService({pool,store=createHuntStore(pool),providers=createHuntProviders(),environment=process.env,onPersist=()=>{},onComplete=async()=>{},resolver}={}){
 const careerEnabled=environment.NODE_ENV!=='production'&&environment.MULTISOURCE_HUNTS_ENABLED==='true'
 const career=()=>resolver??=createCareerResolver({providers,secret:environment.JWT_SECRET})
 const requireCareer=()=>{if(!careerEnabled)throw new HttpError(503,'HUNT_ACTIVATION_GATED','Career discovery requires explicit isolated local activation')}
 let running=null,stopped=false,recoveryTimer,controller,currentId
 async function execute(lease){
  controller=new AbortController();currentId=lease.id
  const deadline=setTimeout(()=>controller.abort(),Math.max(1,new Date(lease.deadline)-Date.now()))
  let checking=false
  const heartbeat=setInterval(async()=>{if(checking)return;checking=true;try{if(!await store.heartbeat(lease))controller.abort()}catch{controller.abort()}finally{checking=false}},10000)
  try{
   for(const fetch of await store.pending(lease)){
    if(stopped)break
    if(controller.signal.aborted){await store.failSource(lease,fetch,'CANCELLED');continue}
    let result
    try{
     const source=await store.begin(lease,fetch)
     result=await providers.retrieve(source,{signal:controller.signal})
     if(controller.signal.aborted)throw Object.assign(Error(),{code:'LEASE_LOST'})
     if(result.status==='failed')throw Object.assign(Error(),{code:result.error?.code||'INVALID_RESPONSE'})
     for(const job of result.jobs){if(controller.signal.aborted)throw Object.assign(Error(),{code:'LEASE_LOST'});const outcome=await store.save(lease,fetch,job);if(outcome==='inserted'||outcome==='updated')onPersist()}
     await store.completeSource(lease,fetch,result) // all providers lack proven closure authority
    }catch(error){if(!stopped)await store.failSource(lease,fetch,codes.has(error.code)?error.code:'STORAGE_FAILED',result?.snapshot,result?.counts)}
   }
   if(!stopped){await store.finish(lease);try{await onComplete(lease.owner,lease.id)}catch{}}
  }finally{clearTimeout(deadline);clearInterval(heartbeat);controller=null;currentId=null}
 }
 async function work(){
  const active=await store.active();if(!active||stopped)return
  const lease=await store.claim(active.id)
   if(lease){await execute(lease);if(!stopped){const current=await store.active();if(current){recoveryTimer=setTimeout(wake,Math.max(10,new Date(current.leaseuntil||Date.now()).getTime()-Date.now()+10));recoveryTimer.unref?.()}}}
  else if(!stopped){const current=await store.active();if(current){recoveryTimer=setTimeout(wake,Math.max(10,new Date(current.leaseuntil||Date.now()).getTime()-Date.now()+10));recoveryTimer.unref?.()}}
 }
 function wake(){if(stopped||running)return;clearTimeout(recoveryTimer);running=work().catch(()=>{}).finally(()=>{running=null})}
 const service={
  list:user=>store.list(user),
  async add(user,body){fields(body,['url','label','resolutionProof','confirmed']);let board
   if(body.resolutionProof){requireCareer();const verified=career().verify(user,body.resolutionProof,body.confirmed);board={...verified.source,evidence:verified.evidence}}else board=providers.identify(body.url)
   if(['custom','smartrecruiters'].includes(board.provider))requireCareer()
   return store.add(user,board,body.label===undefined?null:label(body.label),body.resolutionProof?'resolved_public_career_page':'user_supplied')},
  async resolve(user,body){requireCareer();fields(body,['url']);return career().resolve(user,body.url)},
  async parseImport(_user,body){requireCareer();fields(body,['text','format']);return {entries:parseCompanyImport(body.text,body.format)}},
  async resolveBatch(user,body){requireCareer();fields(body,['entries']);if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>5)throw input();const out=[],seen=new Set(),existing=await store.list(user)
   for(const entry of body.entries){fields(entry,['url','label']);if(entry.label!==undefined)label(entry.label);const resolved=await career().resolve(user,entry.url);const candidates=resolved.candidates?.map(c=>({...c,duplicate:existing.some(s=>s.canonicalkey===c.source.key)||seen.has(c.source.key)}));for(const c of candidates??[])seen.add(c.source.key);out.push({...resolved,label:entry.label??null,candidates})}return {results:out}},
  async saveBatch(user,body){requireCareer();fields(body,['entries']);if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>5)throw input();const results=[];for(const entry of body.entries){try{results.push({status:'saved',source:await service.add(user,entry)})}catch(e){results.push({status:'failed',code:e instanceof HttpError?e.code:'STORAGE_FAILED',message:e instanceof HttpError?e.message:'Source could not be saved'})}}return {results}},
  async catalog(){return {companies:JSON.parse(await readFile(new URL('../config/careerCatalog.json',import.meta.url),'utf8')),note:'Catalog verification dates are historical; inclusion does not establish current vacancies or candidate eligibility.'}},
  async patch(user,id,body){fields(body,['label','enabled','restore']);if(!Object.keys(body).length||body.enabled!==undefined&&typeof body.enabled!=='boolean'||body.restore!==undefined&&body.restore!==true)throw input();return store.patch(user,id,{...body,...(body.label!==undefined?{label:label(body.label)}:{})})},
  remove:(user,id)=>store.patch(user,id,{remove:true}),
  async validate(user,body){fields(body,['url','sourceId']);if(body.sourceId!==undefined&&(typeof body.sourceId!=='string'||body.sourceId.length>100))throw input();const source=body.sourceId?await store.getSource(user,body.sourceId):null
   const board=source?.provider==='custom'?{provider:source.provider,region:source.region,token:source.boardtoken,key:source.canonicalkey,sourceurl:source.sourceurl}:providers.identify(body.url)
   if(source&&source.canonicalkey!==board.key)throw input()
   if(['custom','smartrecruiters'].includes(board.provider))requireCareer()
   const result=await providers.retrieve({...board,boardtoken:board.token,label:source?.label??undefined},{})
   const status=result.status==='failed'?'failed':result.snapshot.invalidRecords||!result.snapshot.enumerationComplete||!result.snapshot.identityComplete?'partial':'valid'
   if(body.sourceId)await store.validation(user,body.sourceId,status,result.error?.code??null)
   return {identity:board,status,counts:result.counts,error:result.error} // no employer text/IDs in validation response
  },
  async importGreenhouse(user){const sources=[];for(const company of greenhouseBoards(environment))sources.push(await store.add(user,{provider:'greenhouse',region:'global',token:company.token,key:`greenhouse:global:${company.token}`},company.name,'legacy_configured_catalog',true));return sources},
  async create(user,body){fields(body,['sourceIds','requestKey']);const ids=body.sourceIds
   if(ids!==undefined&&(!Array.isArray(ids)||!ids.length||ids.length>8||ids.some(x=>typeof x!=='string'||x.length>100)||new Set(ids).size!==ids.length))throw input()
   if(typeof body.requestKey!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(body.requestKey))throw input()
   const run=await store.create(user,ids??null,body.requestKey);setImmediate(wake);return {id:run.id,status:run.status}
  },
  get:(user,id)=>store.get(user,id),
  async cancel(user,id){const result=await store.cancel(user,id);if(id===currentId)controller?.abort();setImmediate(wake);return result},
  start:wake,wake,
  async drain(){await running},
  async close(){stopped=true;clearTimeout(recoveryTimer);controller?.abort();await running}
 }
 return service
}
