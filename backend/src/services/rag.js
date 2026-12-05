import {DISCOVERY_PROVIDERS} from '../config/discoveryProviders.js'
import { ragConfig } from '../config/rag.js'
import { createRagStore } from '../db/rag.js'
import { createRagEmbeddings, validateUnitVector } from './ragEmbeddings.js'
import { chunkDocument, textHash } from './jobDocuments.js'
import { requireUserId } from '../utils/tenant.js'
import { HttpError } from '../utils/httpError.js'
import { ROLE_CATEGORIES, EXPERIENCE_LEVELS, EMPLOYMENT_TYPES } from '../utils/jobDocument.js'
let indexActive = false

export function indexingOptions(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key=>!['limit','dryRun','force'].includes(key))) throw new HttpError(400,'INVALID_OPTIONS','Invalid indexing options')
  const { limit=25, dryRun=false, force=false }=value
  if (!Number.isInteger(limit) || limit<1 || limit>500 || typeof dryRun!=='boolean' || typeof force!=='boolean') throw new HttpError(400,'INVALID_OPTIONS','Index limit must be 1-500; dryRun and force must be boolean')
  return {limit,dryRun,force}
}
export function retrievalOptions(query, options = {}) {
  if (typeof query!=='string' || !query.trim() || query.length>2000 || !options || typeof options!=='object' || Array.isArray(options) || Object.keys(options).some(key=>!['topK','filters'].includes(key))) throw new HttpError(400,'INVALID_QUERY','Use a nonempty query up to 2000 characters')
  const {topK=5,filters={}}=options
  if (!Number.isInteger(topK)||topK<1||topK>20||!filters||typeof filters!=='object'||Array.isArray(filters)) throw new HttpError(400,'INVALID_QUERY','topK must be 1-20 and filters must be an object')
  const enums={provider:DISCOVERY_PROVIDERS,workplaceType:['remote','hybrid','onsite','unknown'],roleCategory:ROLE_CATEGORIES,experienceLevel:EXPERIENCE_LEVELS,employmentType:EMPLOYMENT_TYPES,locationEligibility:['india','india_remote','other','unknown']}
  for(const [key,value] of Object.entries(filters)) {
    if(!['company','location','companySourceId','provider','workplaceType',...Object.keys(enums)].includes(key)||typeof value!=='string'||!value.trim()||value.length>100||(enums[key]&&!enums[key].includes(value))) throw new HttpError(400,'INVALID_QUERY','Invalid retrieval metadata filter')
  }
  return {query:query.replace(/\s+/g,' ').trim(),topK,filters}
}
export function createRagService({pool,config=ragConfig(),store=createRagStore(pool,config),embeddings=createRagEmbeddings({config}),logger=console,now=()=>performance.now(),onDocument=async()=>{},shouldContinue=()=>true,maxChunks=5000}={}) {
  const status = async userId => {
      requireUserId(userId)
      try { return await store.status(userId) }
      catch(error) { if(error instanceof HttpError)throw error;throw new HttpError(503,'RAG_STORAGE_UNAVAILABLE','Knowledge base storage is unavailable; review the pending migration and database health') }
  }
  return {
    config, status,
    async index(userId, options={}) {
      requireUserId(userId); const {limit,dryRun,force}=indexingOptions(options),started=now()
      if(indexActive)throw new HttpError(409,'RAG_INDEX_IN_PROGRESS','An indexing operation is already active in this process')
      indexActive=true
      try {
      const summarize=(before,ids)=>({dryRun,force,jobsConsidered:before.availableDocuments,jobsAlreadyIndexed:before.indexedDocuments,
        jobsRequiringIndexing:force?before.availableDocuments:before.pendingDocuments,jobsSelected:ids.length,jobsSuccessfullyIndexed:0,
        chunksGenerated:0,embeddingsGenerated:0,embeddingsReused:0,failedJobs:0,skippedJobs:0,changedDuringIndexing:0,remainingPendingJobs:before.pendingDocuments,durationMs:0})
      if(dryRun) { const {status,ids}=await store.preview(userId,limit,force); return {...summarize(status,ids),durationMs:Math.round(now()-started)} }
      return await store.withOwner(userId,async session=>{
        const before=await session.status(),ids=await session.candidates(limit,force),summary=summarize(before,ids)
        for(const [ordinal,id] of ids.entries()) {
          let job
          try {
            job=await session.load(id)
            if(!job || (job.ready&&!force)) {summary.skippedJobs++;continue}
            const chunks=chunkDocument(job.description,await embeddings.tokenizer(),config)
            if(chunks.length>maxChunks)throw new HttpError(422,'DOCUMENT_TOO_LARGE','Document exceeds the indexing chunk budget')
            summary.chunksGenerated+=chunks.length
            const reusable=new Map()
            if(!force) for(const row of await session.reusable(id)) {
              try {if(textHash(row.content)===row.contenthash)reusable.set(row.contenthash,validateUnitVector(JSON.parse(row.vector)))}catch { /* Invalid old rows are regenerated, never silently accepted. */ }
            }
            const missing=[]
            for(const chunk of chunks) {
              if(reusable.has(chunk.contentHash)) {chunk.embedding=reusable.get(chunk.contentHash);summary.embeddingsReused++}
              else missing.push(chunk)
            }
            for(let start=0;start<missing.length;start+=config.batchSize) {
              if(!shouldContinue())throw new HttpError(503,'RAG_BUSY','Indexing is stopping')
              const batch=missing.slice(start,start+config.batchSize),vectors=await embeddings.embedBatch(batch.map(chunk=>chunk.content))
              if(vectors.length!==batch.length)throw new Error('Invalid embedding batch')
              for(const [index,chunk] of batch.entries()) {chunk.embedding=validateUnitVector(vectors[index]);summary.embeddingsGenerated++}
            }
            const published=await session.publish(id,job.snapshot,chunks)
            await onDocument({id,snapshot:job.snapshot,published})
            if(published) summary.jobsSuccessfullyIndexed++
            else {summary.skippedJobs++;summary.changedDuringIndexing++}
            logger.log(JSON.stringify({event:'rag_document',ordinal:ordinal+1,total:ids.length,status:published?'indexed':'source_changed',chunks:chunks.length}))
          } catch(error) {
            await onDocument({id,snapshot:job?.snapshot,error})
            summary.failedJobs++
            const code=error instanceof HttpError?error.code:'RAG_DOCUMENT_FAILED'
            logger.warn(JSON.stringify({event:'rag_document',ordinal:ordinal+1,total:ids.length,status:'failed',code}))
            if(code==='RAG_MODEL_UNAVAILABLE') { summary.skippedJobs+=ids.length-ordinal-1;break }
          }
        }
        summary.remainingPendingJobs=(await session.status()).pendingDocuments
        summary.durationMs=Math.round(now()-started)
        return summary
      })
      } finally { indexActive=false }
    },
    async retrieve(userId,query,options={}) {
      requireUserId(userId);const request=retrievalOptions(query,options)
      // Readiness/migration check runs before potentially expensive inference.
      const knowledge=await status(userId)
      if(!knowledge.validChunks)return []
      const vector=validateUnitVector(await embeddings.embed(request.query))
      try { return await store.search(userId,vector,request.topK,request.filters) }
      catch(error) { if(error instanceof HttpError)throw error;throw new HttpError(503,'RAG_STORAGE_UNAVAILABLE','Knowledge base retrieval is unavailable; review database health') }
    }
  }
}
