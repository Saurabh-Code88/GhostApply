import {FAST_MODEL} from '../config/llm.js'
import {groqCooldownMs} from '../utils/groqCooldown.js'
import { GROUNDED_SYSTEM_PROMPT, CONTEXT_LIMITS } from './ragContext.js'
import { validateSelection, renderSelection } from './evidenceSelection.js'
export function validateGroundedOutput(content,context,intent) {
 if(typeof content!=='string'||content.length>14000)return null
 let value
 try { value=JSON.parse(content) } catch { return null }
 const selection=validateSelection(value,context)
 return selection?renderSelection(selection,context,intent):null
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
