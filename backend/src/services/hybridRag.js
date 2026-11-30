import {randomUUID} from 'node:crypto'
import { HttpError } from '../utils/httpError.js'
import { requireUserId } from '../utils/tenant.js'
import { ragConfig } from '../config/rag.js'
import { createHybridStore } from '../db/hybrid.js'
import { createRagEmbeddings } from './ragEmbeddings.js'
import { createLlmService } from './llm.js'
import { understandQuery } from './queryIntent.js'
import { eligible,reviewEligibility } from './jobEligibility.js'
import { fuseJobs,RETRIEVAL_LIMITS } from './ragRanking.js'
import { buildContext,resumeEvidence } from './ragContext.js'
import { createGroundedGenerator } from './ragGeneration.js'
let active=0
// Shared across service instances in this process; fail fast rather than queue CPU/Groq work.
export async function ragWork(work){if(active>=1)throw new HttpError(503,'RAG_BUSY','Another AI search is active; retry shortly');active++;try{return await work()}finally{active--}}
export function createHybridRag({pool,config=ragConfig(),environment=process.env,store=createHybridStore(pool,config),embeddings=createRagEmbeddings({config}),getClient=createLlmService({environment}).getClient,generator=createGroundedGenerator({getClient,environment}),gate=ragWork}={}) {
 async function verify(result){
  if(!result.jobs.length){result.sources=[];return false}
  const references=result.jobs.flatMap(j=>j.evidence),current=await store.verify(result.owner,references),byId=new Map(current.map(r=>[r.chunkId,r]))
  const changed=result.jobs.some(j=>j.evidence.some(c=>!byId.has(c.chunkId)||byId.get(c.chunkId).documentHash!==c.documentHash||byId.get(c.chunkId).jobId!==j.jobId))
  result.jobs=result.jobs.filter(j=>j.evidence.every(c=>byId.has(c.chunkId)&&byId.get(c.chunkId).documentHash===c.documentHash&&byId.get(c.chunkId).jobId===j.jobId))
  for(const job of result.jobs)job.applicationUrl=byId.get(job.evidence[0].chunkId).applicationUrl
  result.sources=result.jobs.flatMap(j=>j.evidence.map(c=>({sourceId:c.sourceId,retrievalSession:result.retrieval.sessionId,jobId:j.jobId,chunkId:c.chunkId,documentHash:c.documentHash,applicationUrl:j.applicationUrl,title:j.title,company:j.company})))
  return changed
 }
 async function retrieve(owner,input){
  requireUserId(owner);const intent=understandQuery(input),started=performance.now()
  const candidates=await store.eligibleJobs(owner,intent.strict),jobs=candidates.filter(j=>eligible(j,intent.strict)).map(j=>({...j,eligibilityReview:reviewEligibility(j)}))
  let resume=null
  if(intent.useResume){const owned=await store.resume(owner);if(!owned)throw new HttpError(404,'RESUME_NOT_FOUND','Upload a resume or turn off resume personalization');resume=resumeEvidence(owned)}
  let vector=null,degradedReason=null
  if(jobs.length){try{vector=await embeddings.embed(intent.semanticQuery)}catch(error){degradedReason=error.code==='QUERY_TOO_LONG'?'QUERY_EXCEEDS_EMBEDDING_CONTEXT':'LOCAL_MODEL_UNAVAILABLE'}}
  const lists=jobs.length?await store.candidates(owner,jobs,{vector,keywordQuery:intent.keywordQuery,poolLimit:60}):{vector:[],keyword:[]}
  const ranked=fuseJobs(lists,jobs,intent,resume?.skills||[])
  ranked.forEach((job,ji)=>job.evidence.forEach((c,ci)=>{c.sourceId=`J${ji+1}-C${ci+1}`}))
  const result={owner,intent,jobs:ranked,sources:[],retrieval:{sessionId:randomUUID(),mode:degradedReason?'keyword_only':'hybrid',degradedReason,metadataCandidates:candidates.length,eligibleCandidates:jobs.length,
   vectorCandidateChunks:lists.vector.length,keywordCandidateChunks:lists.keyword.length,ranking:RETRIEVAL_LIMITS,elapsedMs:0},generation:{status:'not_requested'},resumeSummary:resume?{used:true,skills:resume.skills,selectedPassages:resume.passages.length,limitation:resume.limitation}:{used:false},answer:null}
  await verify(result)
  result.retrieval.elapsedMs=Math.round(performance.now()-started)
  if(!result.jobs.length){result.answer=jobs.length?'No current indexed evidence matched this query. Try different terms or review explicit filters.':'No current indexed vacancies satisfy these constraints. Unknown eligibility is not treated as a suitable match.';result.generation={status:'not_needed',reason:'NO_RESULTS'}}
  return {result,resume}
 }
 function publicResult(result){const {owner,...safe}=result;return safe}
 return {
  search(owner,input){understandQuery(input);return gate(async()=>publicResult((await retrieve(owner,input)).result))},
  ask(owner,input){understandQuery(input);return gate(async()=>{
   const {result,resume}=await retrieve(owner,input)
   if(!result.jobs.length)return publicResult(result)
   const context=buildContext(result,resume)
   if(!context.allowlist.size){result.generation={status:'unavailable',reason:'CONTEXT_LIMIT'};return publicResult(result)}
   const generation=await generator(context,result.intent)
   const sourceChanged=await verify(result),resumeChanged=resume&&!(await store.resumeCurrent(owner,resume.id,resume.updatedAt))
   if(sourceChanged||resumeChanged){if(resumeChanged)result.resumeSummary={used:false,reason:'RESUME_CHANGED_DURING_REQUEST'};result.generation={status:'source_changed',reason:'SOURCES_CHANGED_DURING_GENERATION'};result.answer='Sources changed during this request. Showing only revalidated search results; retry the question.';return publicResult(result)}
   result.generation={...generation,contextCharacters:context.characters,contextSources:context.allowlist.size,citationVerification:'identity, ownership, current document and retrieval-session allowlist; not full semantic claim verification'}
   if(generation.status==='generated'){
    result.answer=generation.output.answer
    const qualificationEvidence=[]
    for(const source of context.allowlist.values())for(const fact of source.facts){
     if(!fact.skills.length&&!/degree|bachelor|master|cgpa|graduate|years?|onsite|remote|available/i.test(fact.text))continue
     if(!qualificationEvidence.some(f=>f.jobId===source.jobId&&f.text===fact.text))qualificationEvidence.push({jobId:source.jobId,text:fact.text,classification:fact.classification,sourceIds:[source.sourceId]})
    }
    result.generation.output={...generation.output,qualificationEvidence:qualificationEvidence.slice(0,40),limitations:['Summaries use exact source clauses; uncertain classifications remain uncertain. Selected passages may omit qualifications.','Query relevance is not candidate proficiency; resume evidence is not independent verification.','Citation identities are verified; deterministic checks do not prove every possible natural-language claim.']}
   }else result.answer='Search results are available, but AI generation is unavailable or could not be safely validated. Review the evidence and original job pages.'
   return publicResult(result)
  })}
 }
}
