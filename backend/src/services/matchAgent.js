import {createMatchStore} from '../db/matches.js'
import {ragConfig} from '../config/rag.js'
import {createRagEmbeddings,validateUnitVector} from './ragEmbeddings.js'
import {scoreMatch,MATCH_ALGORITHM,versionHash} from './matchScoring.js'
import {validateMatchPreferences} from './matchPreferences.js'
import {HttpError} from '../utils/httpError.js'
import {createRoleClassifier} from './roleIntelligence.js'
const parseVector=v=>typeof v==='string'?JSON.parse(v):v
export function cosine(a,b){if(!Array.isArray(a)||!Array.isArray(b)||a.length!==384||b.length!==384||a.some(v=>!Number.isFinite(v))||b.some(v=>!Number.isFinite(v)))throw Error('INVALID_VECTOR');const dot=a.reduce((s,v,i)=>s+v*b[i],0),norm=Math.sqrt(a.reduce((s,v)=>s+v*v,0)*b.reduce((s,v)=>s+v*v,0));return norm?Math.max(-1,Math.min(1,dot/norm)):0}
export function createMatchAgent({pool,config=ragConfig(),store=createMatchStore(pool,config),embeddings=createRagEmbeddings({config,lowPriority:true}),logger=console}={}){
 let running=null,stopped=false,generation=0,recoveryTimer
 const classifyRole= createRoleClassifier(embeddings)
 const context=async owner=>{const data=await store.context(owner),resumeHash=versionHash(data.resume),snapshot={profile:data.profile,preferences:validateMatchPreferences(data.preferences),resumeHash,model:config.model,processingVersion:config.processingVersion};return {...data,resumeHash,snapshot,algorithm:MATCH_ALGORITHM,version:versionHash({...snapshot,algorithm:MATCH_ALGORITHM})}}
 const ready=async()=>{if(!await store.available())throw new HttpError(503,'MATCH_MIGRATION_REQUIRED','Match Agent requires the separately approved local database migration')}
 async function work(){
  if(!await store.available())return
  // Replay terminal hunt handoffs after a crash; bounded once per event wake.
  const missing=(await pool.query("SELECT h.id,h.userid FROM hunt_runs h WHERE h.status IN ('succeeded','partial') AND NOT EXISTS(SELECT 1 FROM match_hunt_receipts r WHERE r.huntid=h.id) ORDER BY h.finishedat DESC LIMIT 20")).rows
  for(const hunt of missing)await notifyHunt(hunt.userid,hunt.id)
  const c=await pool.connect();let locked=false
  try{
   locked=(await c.query("SELECT pg_try_advisory_lock(hashtext('match-agent'),1) locked")).rows[0].locked;if(!locked)return
   const seen=new Set()
   while(!stopped){const next=await store.next(c,[...seen]);if(!next)break;seen.add(next.id);const run=await store.claim(c,next);if(!run)continue
    try{
     const current=await context(run.userid)
     if(current.version!==run.contextversion){await store.fail(c,run,'CONTEXT_CHANGED');await enqueue(run.userid,'context_changed');continue}
     let vector=await store.resumeVector(run.userid,current.resumeHash),waiting=false,after=''
     for(;;){const jobs=await store.items(c,run,after);if(!jobs.length||stopped)break
      if((await context(run.userid)).version!==run.contextversion){await store.fail(c,run,'CONTEXT_CHANGED');break}
      for(const job of jobs){after=job.id;if(stopped)break
       const indexed=job.indexed&&Boolean(job.vector)
       if(indexed&&!vector){
        // One resume vector per content/model version, never one per vacancy.
        const tokenizer=await embeddings.tokenizer();let text=current.resume.slice(0,1200);while(text.length>1&&tokenizer.encode(text).length>config.contextTokens-8)text=text.slice(0,Math.floor(text.length*0.8))
        vector=validateUnitVector(await embeddings.embed(text))
        await store.saveResumeVector(run.userid,current.resumeHash,vector)
       }
       const result=scoreMatch(job,current.profile,current.preferences,indexed?cosine(parseVector(vector),parseVector(job.vector)):null,await classifyRole(job))
       if(result.semanticPending)waiting=true
       if(!await store.save(c,run,job,result))break
       await c.query("UPDATE match_runs SET leaseuntil=now()+interval '120 seconds' WHERE id=$1 AND leasetoken=$2 AND status='running'",[run.id,run.token])
      }
      await new Promise(resolve=>setImmediate(resolve))
     }
     if(!stopped)await store.finish(c,run,waiting)
    }catch(error){await store.fail(c,run,['RAG_MODEL_UNAVAILABLE','RAG_INFERENCE_FAILED','RAG_BUSY'].includes(error.code)?error.code:'MATCH_EXECUTION_FAILED');logger.warn(JSON.stringify({event:'match_agent',status:'failed',runId:run.id}))}
   }
   // An existing unexpired lease schedules one recovery wake, not idle polling.
   const pending=(await c.query("SELECT min(least(coalesce(leaseuntil,deadlineat),deadlineat)) wake FROM match_runs WHERE status IN ('running','waiting_index') AND deadlineat>now()")).rows[0]?.wake
   if(pending&&!stopped){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(wake,Math.max(10,new Date(pending)-Date.now()+20));recoveryTimer.unref?.()}
  }finally{if(locked)await c.query("SELECT pg_advisory_unlock(hashtext('match-agent'),1)").catch(()=>{});c.release()}
 }
 function wake(){generation++;if(stopped||running)return;const start=generation;running=work().catch(()=>logger.warn(JSON.stringify({event:'match_agent',status:'unavailable'}))).finally(()=>{running=null;if(!stopped&&generation!==start)wake()})}
 async function enqueue(owner,reason='manual'){
  await ready();const current=await context(owner);if(!current.resume.trim())throw new HttpError(404,'RESUME_NOT_FOUND','Upload a readable resume before matching')
  const run=await store.enqueue(owner,current,reason);wake();return {id:run.id,status:run.status,selected:run.selected,truncated:run.truncated}
 }
 async function notifyHunt(owner,id){
  await ready();const valid=(await pool.query("SELECT id FROM hunt_runs WHERE id=$1 AND userid=$2 AND status IN ('succeeded','partial')",[id,owner])).rowCount;if(!valid)return
  try{await enqueue(owner,'hunt:'+id)}catch(e){if(e.code!=='RESUME_NOT_FOUND')throw e}
  await pool.query('INSERT INTO match_hunt_receipts(huntid,userid) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,owner])
 }
 return {enqueue,wake,start:wake,context,available:store.available,
  async huntCompleted(owner,id){try{await notifyHunt(owner,id)}catch{logger.warn(JSON.stringify({event:'match_handoff',status:'pending_recovery'}))}},
  async preferences(owner,value){await ready();if(value===undefined)return store.preferences(owner);const r=await store.preferences(owner,validateMatchPreferences(value));try{await enqueue(owner,'preferences_changed')}catch(e){if(e.code!=='RESUME_NOT_FOUND')throw e}return r},
  async changed(owner,reason='candidate_changed'){try{return await enqueue(owner,reason)}catch(error){if(!['MATCH_MIGRATION_REQUIRED','RESUME_NOT_FOUND'].includes(error.code))logger.warn(JSON.stringify({event:'match_enqueue',status:'unavailable'}));return null}},
  async list(owner,options){await ready();const current=await context(owner);return {...await store.list(owner,current,options),contextVersion:current.version,algorithm:MATCH_ALGORITHM,run:await store.run(owner)}},
  async run(owner,id){await ready();return store.run(owner,id)},
  async cancel(owner,id){await ready();return store.cancel(owner,id)},
  async review(owner,id,status){await ready();if(!['new','saved','dismissed','reviewed'].includes(status))throw new HttpError(400,'INVALID_REVIEW','Choose saved, dismissed, reviewed or new');return store.review(owner,id,status)},
  async drain(){while(running)await running},
  async close(){stopped=true;clearTimeout(recoveryTimer);await running}
 }
}
