import {randomUUID} from 'node:crypto'
import { HttpError } from '../utils/httpError.js'
import { requireUserId } from '../utils/tenant.js'
import { ragConfig } from '../config/rag.js'
import { createHybridStore } from '../db/hybrid.js'
import { createRagEmbeddings } from './ragEmbeddings.js'
import { createLlmService } from './llm.js'
import { understandQuery } from './queryIntent.js'
import { assessConstraints } from './jobEligibility.js'
import { fuseJobs,RETRIEVAL_LIMITS } from './ragRanking.js'
import { buildContext,resumeEvidence } from './ragContext.js'
import { createGroundedGenerator } from './ragGeneration.js'
import { renderEvidence } from './evidenceSelection.js'
import {selectQualificationPassages,selectEligibilityEvidence} from './qualificationEvidence.js'
import {analyzeCandidate} from './candidateEligibility.js'
import {createCandidateProfileStore} from './candidateProfile.js'
let active=0
const allEvidence=job=>[...new Map([...job.evidence,...(job.eligibilityEvidence||[])].map(c=>[c.chunkId,c])).values()]
function candidateReview(job,records,profile){
 const review=analyzeCandidate(records,profile),location=job.eligibilityReview
 if(location?.workplaceConflict||location?.geographicConflict){
  if(review.status==='no_known_conflicts'){review.status='needs_verification';review.label='Needs verification'}
  review.locationConflict={workplace:location.workplaceConflict,geography:location.geographicConflict,evidence:location.locationEvidence,reason:'Structured provider location and employer text conflict; geographic or workplace eligibility is not confirmed'}
 }
 return review
}
// Shared across service instances in this process; fail fast rather than queue CPU/Groq work.
export async function ragWork(work){if(active>=1)throw new HttpError(503,'RAG_BUSY','Another AI search is active; retry shortly');active++;try{return await work()}finally{active--}}
export function createHybridRag({pool,config=ragConfig(),environment=process.env,store=createHybridStore(pool,config),candidateProfiles=pool?createCandidateProfileStore(pool):null,embeddings=createRagEmbeddings({config}),getClient=createLlmService({environment}).getClient,generator=createGroundedGenerator({getClient,environment}),gate=ragWork}={}) {
 async function verify(result){
  if(!result.jobs.length){result.sources=[];return false}
  const references=result.jobs.flatMap(allEvidence),current=await store.verify(result.owner,references),byId=new Map(current.map(r=>[r.chunkId,r]))
  const changed=result.jobs.some(j=>allEvidence(j).some(c=>!byId.has(c.chunkId)||byId.get(c.chunkId).documentHash!==c.documentHash||byId.get(c.chunkId).jobId!==j.jobId))
  result.jobs=result.jobs.filter(j=>allEvidence(j).every(c=>byId.has(c.chunkId)&&byId.get(c.chunkId).documentHash===c.documentHash&&byId.get(c.chunkId).jobId===j.jobId))
  for(const job of result.jobs){const stored=byId.get(job.evidence[0].chunkId);job.applicationUrl=stored.applicationUrl;job.hostedUrl=stored.hostedUrl??job.hostedUrl;job.provider=stored.provider??job.provider;job.region=stored.region??job.region}
  result.sources=result.jobs.flatMap(j=>allEvidence(j).map(c=>({sourceId:c.sourceId,retrievalSession:result.retrieval.sessionId,jobId:j.jobId,chunkId:c.chunkId,documentHash:c.documentHash,applicationUrl:j.applicationUrl,hostedUrl:j.hostedUrl,provider:j.provider,region:j.region,title:j.title,company:j.company})))
  return changed
 }
 async function retrieve(owner,input){
  requireUserId(owner);const intent=understandQuery(input,store.companies?await store.companies(owner):undefined),started=performance.now()
  const candidates=await store.eligibleJobs(owner,intent.strict),assessments=candidates.map(job=>({job,...assessConstraints(job,intent.strict)}))
  const jobs=assessments.filter(a=>a.status==='confirmed').map(a=>({...a.job,eligibilityReview:a.review}))
  const constraintSummary={confirmed:jobs.length,uncertain:assessments.filter(a=>a.status==='uncertain').length,excluded:assessments.filter(a=>a.status==='excluded').length,reasons:{},scope:'Owned current indexed metadata candidates before ranking; confirmation concerns search constraints, not all candidate qualifications'}
  for(const a of assessments)for(const reason of a.reasons)constraintSummary.reasons[reason]=(constraintSummary.reasons[reason]||0)+1
  let resume=null,candidate=null,profileState='not_requested'
  if(intent.useResume){
   if(candidateProfiles)try{candidate=await candidateProfiles.get(owner);profileState=candidate?'confirmed':'not_saved'}catch(error){if(!['CANDIDATE_PROFILE_NOT_ACTIVATED','CANDIDATE_PROFILE_UNAVAILABLE'].includes(error.code))throw error;profileState=error.code}
   const owned=await store.resume(owner)
   if(!owned&&!candidate)throw new HttpError(404,'RESUME_NOT_FOUND','Save a candidate profile, upload a resume or turn off personalization')
   resume=resumeEvidence(owned)
  }
  let vector=null,degradedReason=null
  if(jobs.length){try{vector=await embeddings.embed(intent.semanticQuery)}catch(error){degradedReason=error.code==='QUERY_TOO_LONG'?'QUERY_EXCEEDS_EMBEDDING_CONTEXT':'LOCAL_MODEL_UNAVAILABLE'}}
  const lists=jobs.length?await store.candidates(owner,jobs,{vector,keywordQuery:intent.keywordQuery,poolLimit:60}):{vector:[],keyword:[]}
  const ranked=fuseJobs(lists,jobs,intent.useResume?{...intent,limit:10}:intent,[...new Set([...(resume?.skills||[]),...(candidate?.confirmed?.confirmedSkills||[])])])
  const eligibilityRecords=new Map(),byId=new Map(jobs.map(j=>[j.jobId,j]))
  let passages=[]
  if(store.passages&&ranked.length){
   passages=await store.passages(owner,ranked)
   for(const job of ranked){const selected=selectQualificationPassages(byId.get(job.jobId).description,passages.filter(c=>c.jobId===job.jobId),intent.preferences.skills);if(selected.length)job.evidence=selected;else job.evidence=job.evidence.map(c=>({...c,facts:[]}))}
  }
  if(intent.useResume){
   for(const job of ranked){
    const full=byId.get(job.jobId),selected=selectEligibilityEvidence(full,store.passages?passages:job.evidence)
    job.eligibilityEvidence=selected.sources
    eligibilityRecords.set(job.jobId,selected.records)
    job.candidateEligibility=candidateReview(job,selected.records,candidate)
   }
   const order={no_known_conflicts:0,needs_verification:1,known_conflict:2}
   ranked.sort((a,b)=>order[a.candidateEligibility.status]-order[b.candidateEligibility.status]||b.rrfScore-a.rrfScore)
  }
  const lowerRanked=ranked.slice(intent.limit).map(j=>({title:j.title,company:j.company,applicationUrl:j.applicationUrl,status:j.candidateEligibility?.status}))
  ranked.splice(intent.limit)
  ranked.forEach((job,ji)=>{
   job.evidence.forEach((c,ci)=>{c.sourceId=`J${ji+1}-C${ci+1}`})
   const primary=new Map(job.evidence.map(c=>[c.chunkId,c.sourceId]))
   job.eligibilityEvidence=(job.eligibilityEvidence||[]).map((c,ci)=>({...c,sourceId:primary.get(c.chunkId)||`J${ji+1}-R${ci+1}`}))
   const ids=new Map(allEvidence(job).map(c=>[c.chunkId,c.sourceId]))
   eligibilityRecords.set(job.jobId,(eligibilityRecords.get(job.jobId)||[]).map(r=>({...r,sourceIds:r.sourceIds.map(id=>ids.get(id)).filter(Boolean)})))
  })
  const result={owner,intent,jobs:ranked,sources:[],constraintSummary,retrieval:{sessionId:randomUUID(),mode:degradedReason?'keyword_only':'hybrid',degradedReason,metadataCandidates:candidates.length,eligibleCandidates:jobs.length,
   vectorCandidateChunks:lists.vector.length,keywordCandidateChunks:lists.keyword.length,ranking:RETRIEVAL_LIMITS,elapsedMs:0},generation:{status:'not_requested'},candidateSummary:{enabled:intent.useResume,profileState,ranking:'Eligibility orders a bounded relevance shortlist of up to ten vacancies; mandatory search filters remain unchanged',hiddenByEligibility:0,lowerRanked},resumeSummary:resume?{used:true,skills:resume.skills,selectedPassages:resume.passages.length,limitation:resume.limitation}:{used:false},answer:null}
  await verify(result)
  result.retrieval.elapsedMs=Math.round(performance.now()-started)
  if(!result.jobs.length){result.answer=jobs.length?'No current indexed evidence matched this query. Try different terms or review explicit filters.':'No current indexed vacancies satisfy these constraints. Unknown eligibility is not treated as a suitable match.';result.generation={status:'not_needed',reason:'NO_RESULTS'}}
  const context=buildContext(result,resume)
  if(intent.useResume)for(const job of result.jobs)job.candidateEligibility=candidateReview(job,eligibilityRecords.get(job.jobId)||[],candidate)
  result.evidenceSummary=renderEvidence([...context.evidence.values()],intent,resume)
  return {result,resume,context,candidate,eligibilityRecords}
 }
 function publicResult(result){const {owner,...safe}=result;return safe}
 return {
  search(owner,input){understandQuery(input);return gate(async()=>publicResult((await retrieve(owner,input)).result))},
  ask(owner,input){understandQuery(input);return gate(async()=>{
   const {result,resume,context,candidate,eligibilityRecords}=await retrieve(owner,input)
   if(!result.jobs.length)return publicResult(result)
   if(!context.allowlist.size){result.generation={status:'unavailable',reason:'CONTEXT_LIMIT'};return publicResult(result)}
   const generation=await generator(context,result.intent)
   const sourceChanged=await verify(result),resumeChanged=resume&&!(await store.resumeCurrent(owner,resume.id,resume.updatedAt))
   let candidateChanged=false
   if(candidate)try{const latest=await candidateProfiles.get(owner);candidateChanged=!latest||String(latest.updatedAt)!==String(candidate.updatedAt)}catch{candidateChanged=true}
   const currentContext=buildContext(result,resumeChanged?null:resume)
   result.evidenceSummary=renderEvidence([...currentContext.evidence.values()],result.intent,resumeChanged?null:resume)
   if(result.intent.useResume)for(const job of result.jobs)job.candidateEligibility=candidateReview(job,eligibilityRecords.get(job.jobId)||[],candidateChanged?null:candidate)
   if(candidateChanged){result.candidateSummary.profileState='changed_during_request';result.candidateSummary.lowerRanked=[]}
   if(sourceChanged||resumeChanged){if(resumeChanged)result.resumeSummary={used:false,reason:'RESUME_CHANGED_DURING_REQUEST'};result.generation={status:'source_changed',reason:'SOURCES_CHANGED_DURING_GENERATION'};result.answer='Sources changed during this request. Showing only revalidated search results; retry the question.';return publicResult(result)}
   result.generation={...generation,contextCharacters:context.characters,contextSources:context.allowlist.size,citationVerification:'identity, ownership, current document and retrieval-session allowlist; not full semantic claim verification'}
   if(generation.status==='generated'){
    result.answer=generation.output.answer
    result.generation.output={...generation.output,limitations:[...(generation.output.limitations||[]),'Source identity and classification checks are bounded; they do not prove every possible natural-language interpretation.']}
   }else result.answer='Search results are available, but AI generation is unavailable or could not be safely validated. Review the evidence and original job pages.'
   return publicResult(result)
  })}
 }
}
