import {FAST_MODEL} from '../config/llm.js'
import {groqCooldownMs} from '../utils/groqCooldown.js'
import { parseLlmJson } from '../utils/llmJson.js'
import { skillsIn, TECHNOLOGIES } from './queryIntent.js'
import { GROUNDED_SYSTEM_PROMPT, CONTEXT_LIMITS } from './ragContext.js'
import { QUALIFICATION_INTRO } from './qualificationEvidence.js'
export function validateGroundedOutput(content,context,intent) {
 if(typeof content!=='string'||content.length>14000)return null
 const value=parseLlmJson(content)
 const keys=['answer','recommendations','requiredSkills','preferredSkills','mentionedSkills','matchedSkills','missingSkills','eligibilityConcerns','citations','limitations']
 const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
 const exact=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(n=>Object.hasOwn(v,n))
 if(!exact(value,keys)||value.answer!==QUALIFICATION_INTRO)return null
 for(const [key,max] of Object.entries({recommendations:10,requiredSkills:8,preferredSkills:8,mentionedSkills:8,matchedSkills:16,missingSkills:16,eligibilityConcerns:10,citations:20,limitations:0}))if(!Array.isArray(value[key])||value[key].length>max)return null
 if(value.limitations.some(v=>!text(v,400))||value.citations.some(id=>!context.allowlist.has(id))||new Set(value.citations).size!==value.citations.length)return null
 const idsValid=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=3&&new Set(ids).size===ids.length&&ids.every(id=>context.allowlist.get(id)?.session===context.session&&value.citations.includes(id))
 const jobs=new Set(),knownSkills=new Set([...intent.preferences.skills,...context.resume?.skills||[]])
 const ownedSources=entry=>idsValid(entry.sourceIds)&&entry.sourceIds.every(id=>context.allowlist.get(id).jobId===entry.jobId)
 const exactFact=(entry,field)=>ownedSources(entry)&&entry.sourceIds.some(id=>context.allowlist.get(id).facts.some(f=>f.text===entry[field]))
 for(const entry of value.recommendations){
  if(!exact(entry,['jobId','explanation','sourceIds'])||!text(entry.explanation,600)||!exactFact(entry,'explanation')||jobs.has(entry.jobId))return null
  jobs.add(entry.jobId)
 }
 for(const entry of value.eligibilityConcerns)if(!exact(entry,['jobId','text','sourceIds'])||!text(entry.text,600)||!exactFact(entry,'text'))return null
 const classified=new Set()
 for(const key of ['requiredSkills','preferredSkills','mentionedSkills'])for(const entry of value[key]){
  if(!exact(entry,['jobId','skill','classification','sourceIds'])||!ownedSources(entry))return null
  if(key==='requiredSkills'&&entry.classification!=='required'||key==='preferredSkills'&&entry.classification!=='preferred'||key==='mentionedSkills'&&!['unknown','responsibility'].includes(entry.classification))return null
  const allowed=context.allowedSkills.find(x=>x.jobId===entry.jobId&&x.skill===entry.skill&&x.classification===entry.classification)
  if(!allowed||entry.sourceIds.some(id=>!allowed.sourceIds.includes(id))||classified.has(entry.jobId+'|'+entry.skill))return null
  classified.add(entry.jobId+'|'+entry.skill)
 }
 for(const key of ['matchedSkills','missingSkills'])for(const entry of value[key]){
  if(!exact(entry,key==='matchedSkills'?['jobId','skill','basis','sourceIds']:['jobId','skill','sourceIds'])||!Object.hasOwn(TECHNOLOGIES,entry.skill)||!ownedSources(entry)||!entry.sourceIds.some(id=>skillsIn(context.allowlist.get(id).text).includes(entry.skill)))return null
  if(key==='matchedSkills'&&!knownSkills.has(entry.skill)||key==='missingSkills'&&(!context.resume||context.resume.skills.includes(entry.skill)))return null
  if(key==='matchedSkills'&&(entry.basis==='query_relevance'?!intent.preferences.skills.includes(entry.skill):entry.basis==='resume_evidence'?!context.resume?.skills.includes(entry.skill):true))return null
  if(key==='missingSkills'&&!context.allowedSkills.some(x=>x.jobId===entry.jobId&&x.skill===entry.skill&&x.classification==='required'&&entry.sourceIds.every(id=>x.sourceIds.includes(id))))return null
 }
 // Free-text claims are NOT fully semantically verified. Block especially unsafe guarantees and URLs.
 const serialized=JSON.stringify(value)
 if(/https?:\/\/|www\.|\d\s*%|(?<!not )guaranteed|hiring probability|you (?:will|would) be hired|[$\u20ac\u00a3\u20b9]\s*\d|\b(?:usd|inr|eur|lpa)\b|(?:you are|candidate is) (?:eligible|qualified)|fresher[ -]friendly|suitable for (?:freshers|entry.level|juniors)/i.test(serialized))return null
 if(!value.citations.length||!value.recommendations.length)return null
 return value
}
export function createGroundedGenerator({getClient,environment=process.env,now=Date.now}) {
 let cooldownUntil=0
 return async(context,intent)=>{
  if(now()<cooldownUntil)return {status:'rate_limited',reason:'AI_RATE_LIMITED',retryAfterSeconds:Math.ceil((cooldownUntil-now())/1000)}
  try{
   const client=await getClient()
   // One request, SDK retries disabled by existing lazy client. No content-retry helper.
   const response=await client.chat.completions.create({model:environment.GROQ_MODEL_FAST||FAST_MODEL,temperature:0,max_tokens:CONTEXT_LIMITS.outputTokens,response_format:{type:'json_object'},
    messages:[{role:'system',content:GROUNDED_SYSTEM_PROMPT},{role:'user',content:JSON.stringify(context.payload)}]},{timeout:30000,maxRetries:0})
   if(response.choices?.[0]?.finish_reason==='length')return {status:'invalid_output',reason:'AI_INVALID_OUTPUT'}
   const output=validateGroundedOutput(response.choices?.[0]?.message?.content,context,intent)
   return output?{status:'generated',output}:{status:'invalid_output',reason:'AI_INVALID_OUTPUT'}
  }catch(error){
   if(error.status===429){
    cooldownUntil=now()+Math.max(1000,groqCooldownMs(error.headers,now()))
    return {status:'rate_limited',reason:'AI_RATE_LIMITED',retryAfterSeconds:Math.ceil((cooldownUntil-now())/1000)}
   }
   return {status:'unavailable',reason:error.code==='AI_UNAVAILABLE'?'AI_NOT_CONFIGURED':'AI_UNAVAILABLE'}
  }
 }
}
