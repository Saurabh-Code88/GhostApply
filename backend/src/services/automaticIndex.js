import { createRagStore } from '../db/rag.js'
import { createAutomaticIndexStore } from '../db/automaticIndex.js'
import { createRagService } from './rag.js'
import { createRagEmbeddings } from './ragEmbeddings.js'
import { ragConfig } from '../config/rag.js'

export function createAutomaticIndexer({pool,config=ragConfig(),queue=createAutomaticIndexStore(pool,config),
  store=createRagStore(pool,config),embeddings=createRagEmbeddings({config:{...config,concurrency:1},lowPriority:true}),
  logger=console,intervalMs=2000,idleMs=15000,cooldownMs=60000,onDemand=false}={}) {
  const listeners=new Set()
  let stopped=true,timer=null,inflight=null,owner=null,afterOwner='',unavailable=false,backoffUntil=0,idle=false,wakeGeneration=0
  async function turn() {
    if(stopped || inflight || Date.now()<backoffUntil)return
    inflight=(async()=>{
      try {
        owner=await queue.next(afterOwner);idle=!owner
        if(!owner){unavailable=false;return}
        afterOwner=owner
        const scopedStore={...store,withOwner:(id,work)=>store.withOwner(id,session=>work({...session,candidates:()=>queue.candidates(pool,id)}))}
        let infrastructureFailure=false
        const service=createRagService({config,store:scopedStore,embeddings,logger,maxChunks:128,shouldContinue:()=>!stopped,onDocument:result=>{
          if(result.error && (!result.error.code || ['RAG_MODEL_UNAVAILABLE','RAG_INFERENCE_FAILED','RAG_BUSY'].includes(result.error.code)))infrastructureFailure=true
          return queue.record(owner,result).then(()=>{for(const listener of listeners){try{listener(owner,result)}catch{}}})
        }})
        await service.index(owner,{limit:1})
        unavailable=false
        if(infrastructureFailure){backoffUntil=Date.now()+cooldownMs;unavailable=true}
      } catch { unavailable=true;backoffUntil=Date.now()+cooldownMs;logger.warn(JSON.stringify({event:'rag_worker',status:'temporarily_unavailable'})) }
      finally {owner=null}
    })()
    try {await inflight}finally{inflight=null}
  }
  function schedule(delay=intervalMs) {
    clearTimeout(timer)
    if(!stopped){timer=setTimeout(async()=>{
      const generation=wakeGeneration
      await turn()
      if(generation!==wakeGeneration){schedule(0);return}
      if(onDemand&&idle&&!unavailable){
        try {const retry=await queue.retryDelay();if(generation!==wakeGeneration)schedule(0);else if(retry!==null)schedule(Math.max(intervalMs,retry))}
        catch {unavailable=true;schedule(cooldownMs)}
      }else schedule(Math.max(idle?idleMs:intervalMs,backoffUntil-Date.now()))
    },delay);timer.unref?.()}
  }
  return {
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)},
    start(){if(!stopped)return;stopped=false;schedule(0)},
    wake(){if(stopped)return;wakeGeneration++;if(!inflight)schedule(0)},
    async close(){stopped=true;clearTimeout(timer);await inflight},
    // Explicit single-turn driver used by disposable validation; production uses timers.
    async tick(){await turn()},
    async status(id,base){
      let failures
      try {failures=await queue.failures(id)}catch{return {...base,automaticIndexing:true,indexingState:'temporarily_unavailable',workerAvailable:false,indexingReadiness:{...base.indexingReadiness,requiresExplicitCommand:false}}}
      const indexing=owner===id
      const state=base.ready?'ready':indexing?'indexing':failures.failed===base.pendingDocuments&&failures.failed>0&&base.indexedDocuments===0?'failed':unavailable||failures.cooling>0?'temporarily_unavailable':base.indexedDocuments>0?'partially_searchable':'pending'
      return {...base,automaticIndexing:true,workerAvailable:!stopped&&!unavailable,indexingState:state,indexingDocuments:indexing?1:0,
        failedDocuments:failures.failed,failuresTracked:true,coolingDocuments:failures.cooling,
        indexingReadiness:{...base.indexingReadiness,requiresExplicitCommand:false}}
    }
  }
}
