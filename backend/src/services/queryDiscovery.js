import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {createHuntProviders} from './huntProviders.js'
import {createHuntStore} from '../db/hunts.js'
import {createMatchStore} from '../db/matches.js'
import {understandQuery} from './queryIntent.js'
import {assessConstraints} from './jobEligibility.js'
import {scoreMatch} from './matchScoring.js'
import {matchSkills} from './matchScoring.js'
import {HttpError} from '../utils/httpError.js'

// Only the existing adapters' fixed public API endpoints are requested. No SERP
// scraping, login, anti-bot workaround, paid service or arbitrary URL fetch.
export const publicApiRequest=(url,options)=>{if(!['boards-api.greenhouse.io','api.lever.co','api.eu.lever.co','api.ashbyhq.com','api.smartrecruiters.com'].includes(new URL(url).hostname))throw Error('UNSUPPORTED_API_HOST');return fetch(url,{...options,redirect:'manual',headers:{...options.headers,'Accept-Encoding':'identity'}})}
export async function discoveryCatalog(){return JSON.parse(await readFile(new URL('../config/discoveryCatalog.json',import.meta.url),'utf8'))}
export function selectDiscoveryJobs(jobs,query,context){
 const intent=understandQuery({query,limit:10}),selected=[]
 for(const job of jobs){
  const assessment=assessConstraints(job,intent.strict),match=scoreMatch(job,context.profile,context.preferences)
  if(assessment.status==='excluded'||match.opportunityClass==='unsuitable')continue
  if(!match.matchingSkills.length&&match.missingRequiredSkills.length)continue
  if(intent.preferences.skills.length&&!intent.preferences.skills.some(skill=>matchSkills(job.title+'\n'+job.description).includes(skill)))continue
  selected.push({job,assessment,match})
 }
 return selected.sort((a,b)=>a.match.fresherPriority-b.match.fresherPriority||b.match.matchingSkills.length-a.match.matchingSkills.length)
}
// Use the existing fenced, owner-scoped ingestion path without lifecycle absence
// updates: query-filtered observations are never a complete employer snapshot.
export async function persistDiscoveryResults(owner,results,{store,onPersist=()=>{},onComplete=()=>{}}={}){
 const selected=results.filter(r=>r.selected?.length),sources=[]
 for(const r of selected){const s=r.source,board={provider:s.provider,region:s.region??'global',token:s.token??s.boardtoken,key:`${s.provider}:${s.region??'global'}:${s.token??s.boardtoken}`,sourceUrl:s.careerUrl??null,evidence:{method:'query_driven_public_API',query:r.query,checkedAt:new Date().toISOString(),evidenceUrl:s.evidenceUrl}};sources.push(await store.add(owner,board,s.label,'query_discovery',true))}
 if(!sources.length)return {inserted:0,updated:0,unchanged:0,huntId:null}
 const run=await store.create(owner,sources.map(s=>s.id),randomUUID()),lease=await store.claim(run.id)
 if(!lease)throw new HttpError(409,'HUNT_BUSY','A discovery run is already active')
 const counts={inserted:0,updated:0,unchanged:0,huntId:run.id}
 try{
  for(const f of await store.pending(lease)){
   const source=await store.begin(lease,f),r=selected.find(r=>r.source.provider===source.provider&&(r.source.token??r.source.boardtoken)===source.boardtoken)
   try{
    for(const {job}of r.selected){await store.heartbeat(lease);const outcome=await store.save(lease,f,job);if(outcome==='inserted')counts.inserted++;else if(outcome==='updated')counts.updated++;else if(outcome==='duplicate')counts.unchanged++;else throw new Error('PERSISTENCE_COLLISION')}
    await store.completeSource(lease,f,{...r.result,snapshot:{...r.result.snapshot,lifecycleAuthoritative:false,queryFiltered:true}},false)
   }catch(e){await store.failSource(lease,f,e.message==='PERSISTENCE_COLLISION'?'PERSISTENCE_COLLISION':'STORAGE_FAILED');throw e}
  }
 }finally{await store.finish(lease);await onPersist();await onComplete(owner,run.id)}
 return counts
}
export function createQueryDiscovery({pool,providers=createHuntProviders({apiRequest:publicApiRequest,maxDurationMs:18000,timeoutMs:10000}),catalog=discoveryCatalog,contextStore=createMatchStore(pool,{}),store=createHuntStore(pool),onPersist,onComplete}={}){
 let active=false;const cache=new Map()
 return {async search(owner,body){
  if(!body||Object.keys(body).some(k=>!['query','cursor'].includes(k))||typeof body.query!=='string'||!body.query.trim()||body.query.length>500||!Number.isSafeInteger(body.cursor??0)||(body.cursor??0)<0||(body.cursor??0)>100)throw new HttpError(400,'INVALID_DISCOVERY_QUERY','Use a search up to 500 characters and a valid next-batch cursor')
  if(active)throw new HttpError(409,'DISCOVERY_BUSY','A bounded discovery batch is already running')
  active=true
  try{
  const context=await contextStore.context(owner),saved=await store.list(owner),all=await catalog(),intent=understandQuery({query:body.query,limit:10},all.map(s=>({name:s.label})))
  const sources=all.filter(s=>!intent.strict.company||s.label===intent.strict.company).filter(s=>!saved.some(old=>old.canonicalkey===`${s.provider}:${s.region??'global'}:${s.token}`&&(!old.enabled||old.removedat))).sort((a,b)=>(b.observedFresherYield??0)-(a.observedFresherYield??0))
  const cursor=body.cursor??0,batch=sources.slice(cursor,cursor+6),results=[],summaries=[]
   // Serial source turns provide a hard 108-second batch ceiling and no unbounded queue.
   for(const source of batch){
    const key=`${source.provider}:${source.token}`,old=cache.get(key);let result
    if(old&&old.expires>Date.now())result=old.result
    else{result=await providers.retrieve(source);if(result.status!=='failed'){if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,{result,expires:Date.now()+15*60000})}}
    const selected=selectDiscoveryJobs(result.jobs,body.query,context).slice(0,40)
    results.push({source,result,selected,query:body.query});summaries.push({company:source.label,status:result.status,retrieved:result.counts.retrieved,candidates:selected.length,error:result.error?.code??null,cached:result===old?.result})
   }
   const persisted=await persistDiscoveryResults(owner,results,{store,onPersist,onComplete})
   return {query:body.query,checkedAt:new Date().toISOString(),sources:summaries,...persisted,nextCursor:cursor+batch.length<sources.length?cursor+batch.length:null,catalogSize:sources.length,
    opportunities:results.flatMap(r=>r.selected.map(({job,match})=>({company:job.company,title:job.title,location:job.location,applicationUrl:job.applicationUrl??job.url,experience:match.experience,skills:match.matchingSkills,assessment:match.opportunityClass,checks:match.unknowns.map(r=>r.reason)}))),
    limitations:['Six sources per batch; use the next batch to extend coverage. Catalog ordering uses observed early-career evidence, not popularity.','Unknown experience or candidate requirements remain promising, not established suitability. Cached public snapshots expire after 15 minutes.','Only query-selected jobs are saved; incomplete or filtered scans never close existing jobs.']}
  }finally{active=false}
 }}
}
