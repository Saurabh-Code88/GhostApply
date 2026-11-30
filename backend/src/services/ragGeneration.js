import {FAST_MODEL} from '../config/llm.js'
import {groqCooldownMs} from '../utils/groqCooldown.js'
import { parseLlmJson } from '../utils/llmJson.js'
import { skillsIn, TECHNOLOGIES } from './queryIntent.js'
import { GROUNDED_SYSTEM_PROMPT, CONTEXT_LIMITS } from './ragContext.js'
export function validateGroundedOutput(content,context,intent) {
 if(typeof content!=='string'||content.length>14000)return null
 const value=parseLlmJson(content)
 const keys=['answer','recommendations','matchedSkills','missingSkills','eligibilityConcerns','citations','limitations']
 const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
 const exact=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(n=>Object.hasOwn(v,n))
 if(!exact(value,keys)||!text(value.answer,3000))return null
 for(const [key,max] of Object.entries({recommendations:10,matchedSkills:16,missingSkills:16,eligibilityConcerns:10,citations:20,limitations:8}))if(!Array.isArray(value[key])||value[key].length>max)return null
 if(value.limitations.some(v=>!text(v,400))||value.citations.some(id=>!context.allowlist.has(id))||new Set(value.citations).size!==value.citations.length)return null
 const idsValid=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=3&&new Set(ids).size===ids.length&&ids.every(id=>context.allowlist.get(id)?.session===context.session&&value.citations.includes(id))
 const jobs=new Set(),knownSkills=new Set([...intent.preferences.skills,...context.resume?.skills||[]])
 for(const entry of value.recommendations){
  if(!exact(entry,['jobId','explanation','sourceIds'])||!text(entry.explanation,600)||!idsValid(entry.sourceIds)||jobs.has(entry.jobId)||entry.sourceIds.some(id=>context.allowlist.get(id).jobId!==entry.jobId))return null
  jobs.add(entry.jobId)
 }
 for(const entry of value.eligibilityConcerns)if(!exact(entry,['jobId','text','sourceIds'])||!text(entry.text,600)||!idsValid(entry.sourceIds)||entry.sourceIds.some(id=>context.allowlist.get(id).jobId!==entry.jobId))return null
 for(const key of ['matchedSkills','missingSkills'])for(const entry of value[key]){
  if(!exact(entry,['skill','sourceIds'])||!Object.hasOwn(TECHNOLOGIES,entry.skill)||!idsValid(entry.sourceIds)||!entry.sourceIds.some(id=>skillsIn(context.allowlist.get(id).text).includes(entry.skill)))return null
  if(key==='matchedSkills'&&!knownSkills.has(entry.skill)||key==='missingSkills'&&(!context.resume||context.resume.skills.includes(entry.skill)))return null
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
