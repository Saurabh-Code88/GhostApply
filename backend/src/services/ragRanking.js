import { skillsIn, technicalText } from './queryIntent.js'
export const RETRIEVAL_LIMITS=Object.freeze({candidateChunksPerMethod:60,chunksPerCandidateJob:2,rrfK:60,vectorWeight:1,keywordWeight:1,resumeWeight:0.25,maxJobs:10,chunksPerResult:2})
export function evidenceQuality(chunk,skills=[],keywords=[]) {
 const text=chunk.text||'',label=chunk.sectionLabel||''
 const matches=skills.filter(skill=>skillsIn(text).includes(skill)).length
 const requirements=/responsibilit|qualificat|requirement|what you|skills|experience/i.test(label+' '+text.slice(0,200))?1:0
 const marketing=/about us|about (?:the )?company|benefits|equal opportunity|privacy|ai transformation/i.test(label+' '+text.slice(0,140))?1:0
 const normalized=technicalText(text),lexical=keywords.filter(word=>word.length>=3&&new RegExp('\\b'+technicalText(word)+'\\b').test(normalized)).length
 return matches*2+requirements+lexical*0.25-marketing*2
}
export function fuseJobs(lists,jobs,intent,resumeSkills=[]) {
 const byId=new Map(jobs.map(j=>[j.jobId,j])),scores=new Map(),chunks=new Map()
 for(const [method,weight] of [['vector',1],['keyword',1]]){
  const seen=new Set();let rank=0
  for(const chunk of lists[method]||[]){
   if(!byId.has(chunk.jobId))continue
   if(!chunks.has(chunk.jobId))chunks.set(chunk.jobId,new Map())
   const previous=chunks.get(chunk.jobId).get(chunk.chunkId)||{}
   chunks.get(chunk.jobId).set(chunk.chunkId,{...previous,...chunk,similarity:chunk.similarity??previous.similarity??null})
   if(seen.has(chunk.jobId))continue;seen.add(chunk.jobId);rank++
   scores.set(chunk.jobId,(scores.get(chunk.jobId)||0)+weight/(RETRIEVAL_LIMITS.rrfK+rank))
  }
 }
 if(resumeSkills.length){
  const personal=[...scores.keys()].map(id=>({id,matches:resumeSkills.filter(skill=>[...chunks.get(id).values()].some(c=>skillsIn(c.text).includes(skill))).length})).filter(x=>x.matches>0).sort((a,b)=>b.matches-a.matches||a.id.localeCompare(b.id))
  personal.forEach((entry,index)=>scores.set(entry.id,scores.get(entry.id)+RETRIEVAL_LIMITS.resumeWeight/(RETRIEVAL_LIMITS.rrfK+index+1)))
 }
 return [...scores].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,intent.limit).map(([id,rrfScore])=>{
  const job=byId.get(id),evidence=[...chunks.get(id).values()].sort((a,b)=>evidenceQuality(b,intent.preferences.skills,intent.keywords)-evidenceQuality(a,intent.preferences.skills,intent.keywords)||(b.similarity??-2)-(a.similarity??-2)||a.chunkId.localeCompare(b.chunkId)).slice(0,2)
  const {description,...metadata}=job
  return {...metadata,rrfScore,similarity:Math.max(...evidence.map(e=>e.similarity??-Infinity))===-Infinity?null:Math.max(...evidence.map(e=>e.similarity??-Infinity)),evidence}
 })
}
