import https from 'node:https'
import dns from 'node:dns'
import { Readable } from 'node:stream'

export class ProviderError extends Error {
  constructor(code) { super(code); this.code = code }
}
export const providerMessages = { CAPACITY: 'Fetch document budget exceeded; this board was not ingested. Retry with fewer configured boards', TIMEOUT: 'Public board request timed out', NETWORK: 'Public board could not be reached', RATE_LIMITED: 'Provider rate limit; retry later', HTTP_ERROR: 'Public board returned an unsuccessful status', INVALID_RESPONSE: 'Public board response is invalid', TOO_LARGE: 'Public board exceeded the response limit', BUSY: 'Provider request queue is busy' }
const hosts = Object.freeze({greenhouse:'boards-api.greenhouse.io',ashby:'api.ashbyhq.com',smartrecruiters:'api.smartrecruiters.com'})
const leverHosts=Object.freeze({global:'api.lever.co',eu:'api.eu.lever.co'})
export function validateEndpoint(provider, value, region='global') {
  let url
  try { url=new URL(value) } catch { throw new ProviderError('INVALID_RESPONSE') }
  const host=provider==='lever'&&Object.hasOwn(leverHosts,region)?leverHosts[region]:hosts[provider]
  const pathValid=provider==='smartrecruiters'
    ? region==='global'&&!/^https:\/\/[^/?#]*[:@]/i.test(value)&&/^\/v1\/companies\/[a-zA-Z0-9_-]{1,80}\/postings(?:\/[a-zA-Z0-9_-]{1,128})?$/.test(url.pathname)&&(/\/postings$/.test(url.pathname)?/^\?limit=100&offset=(?:0|[1-9]\d{0,3})$/.test(url.search)&&Number(url.searchParams.get('offset'))<=1900:!url.search)
    : provider==='lever'
    ? !/^https:\/\/[^/?#]*[:@]/i.test(value)&&/^\/v0\/postings\/[a-zA-Z0-9_-]{1,80}$/.test(url.pathname)&&/^\?mode=json&skip=(?:0|[1-9]\d{0,3})&limit=100$/.test(url.search)&&Number(url.searchParams.get('skip'))<=1900
    : provider==='ashby'
      ? region==='global'&&!/^https:\/\/[^/?#]*[:@]/i.test(value)&&/^\/posting-api\/job-board\/[a-zA-Z0-9_-]{1,80}$/.test(url.pathname)&&url.search==='?includeCompensation=false'
      : provider==='greenhouse'&&/^\/v1\/boards\/[a-z0-9_-]{1,80}\/jobs$/.test(url.pathname)&&url.search==='?content=true'
  if(typeof value!=='string'||/[\\%]/.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value)||url.protocol!=='https:' || !host || url.hostname!==host || url.port || url.username || url.password || url.hash || !pathValid) throw new ProviderError('INVALID_RESPONSE')
  return url
}
// Fail closed for IPv6 and special IPv4 ranges. The approved provider currently
// publishes IPv4; IPv6-only connectivity requires a reviewed range policy.
export function publicAddress(address) {
  if(!/^\d+\.\d+\.\d+\.\d+$/.test(address))return false
  const [a,b,c,...rest]=address.split('.').map(Number)
  if([a,b,c,...rest].some(x=>x>255))return false
  return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)
}
export function vettedLookup(lookup=dns.lookup) {
  return (host,options,done)=>lookup(host,{all:true},(error,addresses)=>{
    if(error)return done(error)
    if(!addresses.length||addresses.some(x=>!publicAddress(x.address)))return done(new ProviderError('NETWORK'))
    if(options.all)done(null,addresses);else done(null,addresses[0].address,addresses[0].family)
  })
}
function restrictedRequest(url,{signal}) {
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{signal,headers:{Accept:'application/json','Accept-Encoding':'identity'},lookup:vettedLookup()},res=>{
      const headers=new Headers()
      for(const [key,value] of Object.entries(res.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value)
      resolve({status:res.statusCode,headers,body:Readable.toWeb(res),redirected:false})
    })
    req.on('error',reject)
  })
}
let running=0
const waiters=[], cooldowns=new Map()
async function limited(work,signal){
  if(signal?.aborted)throw new ProviderError('TIMEOUT')
  if(running>=3){
    if(waiters.length>=100)throw new ProviderError('BUSY')
    await new Promise((resolve,reject)=>{
      const ready=()=>{signal?.removeEventListener('abort',abort);resolve()}
      const abort=()=>{const i=waiters.indexOf(ready);if(i>=0)waiters.splice(i,1);reject(new ProviderError('TIMEOUT'))}
      waiters.push(ready);signal?.addEventListener('abort',abort,{once:true})
    })
  }else running++
  try{return await work()}finally{const next=waiters.shift();if(next)next();else running--}
}
export function createProviderTransport({provider='greenhouse',region='global',sourceSignal,request=restrictedRequest,now=Date.now,timeoutMs=15000,maxBytes=32*1024*1024,
  cooldown={get:()=>cooldowns.get(provider+':'+region)||0,set:value=>cooldowns.set(provider+':'+region,value)}}={}) {
  if(!(['greenhouse','ashby','smartrecruiters'].includes(provider)&&region==='global'||provider==='lever'&&Object.hasOwn(leverHosts,region))||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw new Error('Invalid provider transport budget')
  return {async json(value,{signal,maxBytes:remainingBytes=maxBytes}={}){
    signal=sourceSignal&&signal?AbortSignal.any([sourceSignal,signal]):sourceSignal||signal
    if(!Number.isInteger(remainingBytes)||remainingBytes<1||remainingBytes>maxBytes)throw new ProviderError('TOO_LARGE')
    const byteLimit=Math.min(maxBytes,remainingBytes),url=validateEndpoint(provider,value,region)
    return limited(async()=>{
      if(signal?.aborted)throw new ProviderError('TIMEOUT')
      if(now()<cooldown.get())throw new ProviderError('RATE_LIMITED')
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs)
      const abort=()=>controller.abort()
      signal?.addEventListener('abort',abort,{once:true})
      let response
      try{
        response=await request(url.href,{signal:controller.signal,redirect:'error',headers:{Accept:'application/json'}})
        if(response.redirected||response.status>=300&&response.status<400)throw new ProviderError('HTTP_ERROR')
        if(response.status===429){
          const retry=response.headers.get('retry-after'),seconds=Number(retry)
          const delay=retry&&Number.isFinite(seconds)?Math.max(1,seconds)*1000:Math.max(60000,Date.parse(retry)-now()||0)
          cooldown.set(Math.max(cooldown.get(),now()+delay));throw new ProviderError('RATE_LIMITED')
        }
        if(response.status!==200)throw new ProviderError('HTTP_ERROR')
        if(!/application\/json/i.test(response.headers.get('content-type')||'')||response.headers.get('content-encoding')&&!/^identity$/i.test(response.headers.get('content-encoding')))throw new ProviderError('INVALID_RESPONSE')
        if(Number(response.headers.get('content-length'))>byteLimit)throw new ProviderError('TOO_LARGE')
        const parts=[];let bytes=0
        for await(const chunk of response.body){bytes+=chunk.length;if(bytes>byteLimit)throw new ProviderError('TOO_LARGE');parts.push(chunk)}
        try{return {payload:JSON.parse(Buffer.concat(parts).toString('utf8')),bytes}}catch{throw new ProviderError('INVALID_RESPONSE')}
      }catch(error){if(error instanceof ProviderError)throw error;throw new ProviderError(controller.signal.aborted?'TIMEOUT':'NETWORK')}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();try{await response?.body?.cancel()}catch{}}
    },signal)
  }}
}
