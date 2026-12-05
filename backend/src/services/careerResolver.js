import {createHmac,timingSafeEqual} from 'node:crypto'
import {createCareerTransport,publicCareerUrl} from './careerTransport.js'
import {extractCareerPage} from './careerExtraction.js'
import {customIdentity} from './customCareers.js'
import {HttpError} from '../utils/httpError.js'
export function sourceBoardUrl(source){
 if(source.provider==='custom')return source.sourceurl??source.sourceUrl
 const token=source.boardtoken??source.token
 return source.provider==='greenhouse'?`https://boards.greenhouse.io/${token}`:source.provider==='ashby'?`https://jobs.ashbyhq.com/${token}`:source.provider==='smartrecruiters'?`https://careers.smartrecruiters.com/${token}`:`https://jobs.${source.region==='eu'?'eu.':''}lever.co/${token}`
}
function boardCandidate(value,providers){
 try{return providers.identify(value)}catch{}
 try{const u=new URL(value)
  if(['boards.greenhouse.io','job-boards.greenhouse.io'].includes(u.hostname)&&u.pathname==='/embed/job_board'&&/^[a-z0-9_-]{1,80}$/.test(u.searchParams.get('for')??''))return providers.identify('https://boards.greenhouse.io/'+u.searchParams.get('for'))
  const token=u.pathname.split('/').filter(Boolean)[0]
  if(['jobs.lever.co','jobs.eu.lever.co','jobs.ashbyhq.com','boards.greenhouse.io','job-boards.greenhouse.io','jobs.smartrecruiters.com','careers.smartrecruiters.com','www.smartrecruiters.com'].includes(u.hostname)&&/^[a-zA-Z0-9_-]{1,80}$/.test(token??''))return providers.identify(u.origin+'/'+token)
 }catch{}return null
}
export function createCareerResolver({providers,secret,transportFactory=()=>createCareerTransport()}={}){
 let active=0
 const sign=value=>createHmac('sha256',secret).update(value).digest('base64url')
 function proof(owner,source,confidence,evidence){const payload=Buffer.from(JSON.stringify({owner,source,confidence,evidence,expires:Date.now()+20*60000})).toString('base64url');return payload+'.'+sign(payload)}
 function verify(owner,token,confirmed=false){
  if(typeof token!=='string'||token.length>10000)throw new HttpError(400,'INVALID_RESOLUTION','Resolve the career URL again')
  const [payload,signature,...extra]=token.split('.'),expected=Buffer.from(sign(payload??'')),given=Buffer.from(signature??'')
  if(extra.length||given.length!==expected.length||!timingSafeEqual(given,expected))throw new HttpError(400,'INVALID_RESOLUTION','Resolution proof is invalid')
  let data;try{data=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'))}catch{throw new HttpError(400,'INVALID_RESOLUTION','Resolution proof is invalid')}
  if(data.owner!==owner||data.expires<Date.now())throw new HttpError(400,'INVALID_RESOLUTION','Resolution expired or belongs to another owner')
  if(data.confidence!=='high'&&confirmed!==true)throw new HttpError(409,'CONFIRM_SOURCE','Confirm this uncertain or ambiguous discovery before saving')
  return data
 }
 async function resolve(owner,value){
  if(active>=2)throw new HttpError(429,'RESOLVER_BUSY','Another career-page resolution is active; retry this batch later')
  active++;let transport
  try{
   const url=publicCareerUrl(value),direct=boardCandidate(url.href,providers)
   const result=(candidates,evidence,status)=>({inputUrl:url.href,status,confidence:candidates.length===1?candidates[0].confidence:'ambiguous',candidates:candidates.map(c=>({...c,url:sourceBoardUrl(c.source),proof:proof(owner,c.source,candidates.length>1?'ambiguous':c.confidence,evidence)})),evidence,requiresConfirmation:candidates.length!==1||candidates[0].confidence!=='high'})
   if(direct)return result([{source:direct,confidence:'high'}],[{method:'direct_supported_url',url:url.href}],'resolved')
   if(/(?:^|\.)myworkdayjobs.com$|(?:^|\.)myworkdaysite.com$/i.test(url.hostname))return {inputUrl:url.href,status:'unsupported',code:'WORKDAY_UNSUPPORTED',message:'No documented anonymous Workday interface has been established. Open the employer page manually; private CXS endpoints are not used.',candidates:[],evidence:[]}
   transport=transportFactory();const page=await transport.page(url.href),extracted=extractCareerPage(page.text,page.url),found=new Map(),evidence=[]
   const redirected=boardCandidate(page.url,providers);if(redirected){found.set(redirected.key,redirected);evidence.push({method:'validated_redirect',url:page.url})}
   for(const link of extracted.links){const board=boardCandidate(link.url,providers);if(board&&!found.has(board.key)&&found.size<5){found.set(board.key,board);evidence.push({method:link.kind,url:link.url.slice(0,2000),from:page.url})}}
   if(found.size)return result([...found.values()].map(source=>({source,confidence:found.size===1?'high':'ambiguous'})),evidence,'resolved')
   if(extracted.jobs.length){const source=customIdentity(page.url);return result([{source,confidence:extracted.jobs.every(j=>j.method==='json_ld')?'high':'medium'}],[{method:'declared_public_job_data',url:page.url,records:extracted.jobs.length}],'resolved')}
   // Follow at most one explicitly named careers/jobs link on the SAME host.
   // Never crawl arbitrary links or make a private API request to render JS.
   const follow=extracted.links.find(l=>{try{const x=publicCareerUrl(l.url);return x.origin===new URL(page.url).origin&&x.href!==page.url&&/(?:careers?|jobs?|openings|positions)/i.test(x.pathname)}catch{return false}})
   if(follow){const next=await transport.page(follow.url),nextData=extractCareerPage(next.text,next.url);for(const link of nextData.links){const board=boardCandidate(link.url,providers);if(board&&!found.has(board.key)&&found.size<5){found.set(board.key,board);evidence.push({method:'official_career_link',url:link.url,from:next.url})}}if(found.size)return result([...found.values()].map(source=>({source,confidence:found.size===1?'high':'ambiguous'})),evidence,'resolved');if(nextData.jobs.length)return result([{source:customIdentity(next.url),confidence:'medium'}],[{method:'linked_structured_job_data',url:next.url,records:nextData.jobs.length}],'resolved')}
   return {inputUrl:url.href,status:'unsupported',code:'UNSUPPORTED_CAREER_PAGE',message:'No supported ATS board or complete structured public JobPosting records found. JavaScript-only pages and unstructured listings require manual use.',candidates:[],evidence:[],requests:transport.stats().requests}
  }catch(error){return {inputUrl:error.code==='UNSAFE_URL'?null:typeof value==='string'?value.slice(0,2000):null,status:'failed',code:error.code??'NETWORK',message:error instanceof HttpError?error.message:'Public career page is unavailable',candidates:[],evidence:[]}}
  finally{transport?.close();active--}
 }
 return {resolve,verify}
}
