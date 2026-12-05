import https from 'node:https'
import {isIP} from 'node:net'
import dns from 'node:dns'
import {Readable} from 'node:stream'
import {publicAddress} from './providerTransport.js'
import {HttpError} from '../utils/httpError.js'
export const careerError=code=>new HttpError(422,code,({UNSAFE_URL:'Use a public HTTPS career page without credentials, custom ports or private addresses.',ROBOTS_DENIED:'This site does not permit automated access to this path.',RESTRICTED:'The site requires access permission or blocks automated requests.',RATE_LIMITED:'The site is rate limited; retry later without repeated requests.',TOO_LARGE:'The page exceeded the bounded download budget.',TIMEOUT:'The career site exceeded its request deadline.',UNSUPPORTED_CONTENT:'Only public HTML or JSON pages are supported.',REQUEST_BUDGET:'Career-page request budget exhausted.',NETWORK:'The public site could not be reached safely.'})[code]||'Career page is unavailable')
export function publicCareerUrl(value){
 if(typeof value!=='string'||value.length>2000||/[\s\\\u0000-\u001f]/.test(value)||/%(?:2f|5c|2e|00|0a|0d)/i.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value))throw careerError('UNSAFE_URL')
 let u;try{u=new URL(value)}catch{throw careerError('UNSAFE_URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||isIP(u.hostname.replace(/[\[\]]/g,''))||!u.hostname.includes('.')||/\.$/.test(u.hostname)||/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion)$|(?:^|\.)metadata\./i.test(u.hostname))throw careerError('UNSAFE_URL')
 u.hash='';return u
}
// Same DNS fail-closed/pinning policy as provider transport. Every redirect is a
// separate HTTPS connection with a new vetted lookup; URL validation alone is not SSRF protection.
export function publicCareerAddress(address){
 if(isIP(address)===4)return publicAddress(address)
 if(isIP(address)!==6||! /^[23][0-9a-f]{3}:/i.test(address)||/^2002:|^2001:db8:|^3fff:/i.test(address))return false
 if(/^2001:/i.test(address)&&parseInt(address.split(':')[1]||'0',16)<0x200)return false
 return true
}
export function careerLookup(lookup=dns.lookup){return (host,options,done)=>lookup(host,{all:true},(error,addresses)=>{
 if(error)return done(error)
 if(!addresses.length||addresses.some(a=>!publicCareerAddress(a.address)))return done(careerError('UNSAFE_URL'))
 addresses.sort((a,b)=>a.family-b.family);if(options.all)done(null,addresses);else done(null,addresses[0].address,addresses[0].family)
})}
export function careerRequest(url,{signal}){return new Promise((resolve,reject)=>{
 const req=https.get(url,{signal,lookup:careerLookup(),headers:{Accept:'text/html,application/json,text/plain', 'Accept-Encoding':'identity','User-Agent':'GhostApplyCareerResolver/1.0'}},res=>{
  const headers=new Headers();for(const [k,v] of Object.entries(res.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(','):v)
  resolve({status:res.statusCode,headers,body:Readable.toWeb(res),redirected:false})
 });req.on('error',reject)
})}
export function robotsAllowed(text,path){
 const groups=[];let agents=[],rules=[],seenRules=false
 for(const line of text.split(/\r?\n/)){const m=line.replace(/#.*$/,'').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);if(!m)continue
  const key=m[1].toLowerCase(),value=m[2]
  if(key==='user-agent'){if(seenRules){groups.push({agents,rules});agents=[];rules=[];seenRules=false}agents.push(value.toLowerCase())}
  else if(['allow','disallow'].includes(key)&&agents.length){seenRules=true;if(value)rules.push({allow:key==='allow',path:value})}
 }groups.push({agents,rules})
 const specific=groups.filter(g=>g.agents.some(a=>a!=='*'&&'ghostapplycareerresolver'.includes(a))),selected=specific.length?specific:groups.filter(g=>g.agents.includes('*'))
 let winner=null
 for(const rule of selected.flatMap(g=>g.rules)){
  const pattern=rule.path.split('*').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*').replace(/\\\$$/,'$')
  if(new RegExp('^'+pattern).test(path)&&(!winner||rule.path.length>winner.path.length||rule.path.length===winner.path.length&&rule.allow))winner=rule
 }return !winner||winner.allow
}
const cooldowns=new Map();let activeRequests=0
export function createCareerTransport({request=careerRequest,timeoutMs=10000,maxRequests=6,maxBytes=4*1024*1024,signal}={}){
 if(!Number.isInteger(maxRequests)||maxRequests<1||maxRequests>12||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>8*1024*1024||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Invalid career transport budget')
 let requests=0,bytes=0;const robots=new Map(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000)
 const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal
 async function raw(value){
  const url=publicCareerUrl(value);if(++requests>maxRequests)throw careerError('REQUEST_BUDGET')
  if((cooldowns.get(url.hostname)||0)>Date.now())throw careerError('RATE_LIMITED')
  if(activeRequests>=3)throw careerError('BUSY')
  activeRequests++
  const deadline=AbortSignal.any([combined,AbortSignal.timeout(timeoutMs)]);let response
  try{
   response=await request(url.href,{signal:deadline,redirect:'manual'})
   if(response.redirected)throw careerError('RESTRICTED')
   if(response.status===429){const retry=response.headers.get('retry-after'),seconds=Number(retry);if(cooldowns.size>=1000)cooldowns.delete(cooldowns.keys().next().value);cooldowns.set(url.hostname,Date.now()+Math.min(3600000,Math.max(60000,Number.isFinite(seconds)?seconds*1000:Date.parse(retry)-Date.now()||60000)));throw careerError('RATE_LIMITED')}
   if(response.status===401||response.status===403)throw careerError('RESTRICTED')
   if(response.headers.get('content-encoding')&&!/^identity$/i.test(response.headers.get('content-encoding')))throw careerError('UNSUPPORTED_CONTENT')
   const limit=Math.min(2*1024*1024,maxBytes-bytes);if(Number(response.headers.get('content-length'))>limit)throw careerError('TOO_LARGE')
   const parts=[];let size=0
   for await(const part of response.body??[]){if(deadline.aborted)throw careerError('TIMEOUT');size+=part.length;bytes+=part.length;if(size>limit||bytes>maxBytes)throw careerError('TOO_LARGE');parts.push(part)}
   return {url:url.href,status:response.status,headers:response.headers,text:Buffer.concat(parts).toString('utf8')}
  }catch(error){if(error instanceof HttpError)throw error;throw careerError(deadline.aborted?'TIMEOUT':'NETWORK')}
  finally{activeRequests--;try{await response?.body?.cancel()}catch{}}
 }
 async function permitted(url){
  if(!robots.has(url.origin)){const result=await raw(url.origin+'/robots.txt');if(result.status>=300&&result.status<400)throw careerError('ROBOTS_DENIED');if(result.status!==200&&result.status!==404)throw careerError('ROBOTS_DENIED');robots.set(url.origin,result.status===404?'':result.text)}
  if(!robotsAllowed(robots.get(url.origin),url.pathname+url.search))throw careerError('ROBOTS_DENIED')
 }
 return {async page(value){let url=publicCareerUrl(value);const seen=new Set()
  for(let redirects=0;redirects<=2;redirects++){
   if(seen.has(url.href))throw careerError('RESTRICTED');seen.add(url.href);await permitted(url)
   const result=await raw(url.href)
   if(result.status>=300&&result.status<400){const target=result.headers.get('location');if(!target||redirects===2)throw careerError('RESTRICTED');url=publicCareerUrl(new URL(target,url).href);continue}
   if(result.status!==200)throw careerError('RESTRICTED')
   if(!/text\/html|application\/(?:ld\+)?json|application\/xhtml\+xml/i.test(result.headers.get('content-type')||''))throw careerError('UNSUPPORTED_CONTENT')
   if(/<meta[^>]+(?:name=["']robots["'][^>]+content=["'][^"']*noindex|http-equiv=["']refresh)/i.test(result.text))throw careerError('RESTRICTED')
   return result
  }throw careerError('REQUEST_BUDGET')
 },stats:()=>({requests,bytes}),close:()=>{clearTimeout(timer);controller.abort()}}
}
