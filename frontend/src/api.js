import {createReadCoordinator,retryAt,subscribe} from './readCoordinator.js'
const reads=createReadCoordinator()
export const clearSessionReads=()=>reads.clear()
const base = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '')
export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
export async function apiRequest(path, { token, signal, body, cacheMs, ...options } = {}) {
 const method=(options.method||'GET').toUpperCase(),owner=token||'anonymous'
 const url=new URL(path,'http://local');url.pathname=url.pathname.replace(/\/$/,'');url.searchParams.sort()
 const key=owner+'\n'+url.pathname+url.search
 reads.guard(key)
 async function load(){
  const headers = { ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
  const response = await fetch(`${base}${path}`, { ...options, ...(method!=='GET'?{signal}:{}), headers,
    ...(body !== undefined ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) })
  let data
  try { data = await response.json() }
  catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Server returned an invalid response')
  }
  if (!response.ok) { const error = new ApiError(response.status, data.error?.code || 'REQUEST_FAILED', data.error?.message || (data.summary ? 'Discovery could not finish; inspect source results' : 'Request could not be completed')); error.summary = data.summary;if(response.status===429){error.retryAt=retryAt(response.headers.get('Retry-After'));error.message=`Please wait until ${new Date(error.retryAt).toLocaleTimeString()} before retrying. Your work is preserved.`;reads.cooldown(key,error)} throw error }
  return data
 }
 if(method==='GET')return subscribe(reads.read(key,load,cacheMs??(path.startsWith('/api/resumes')?15*60000:path.includes('/preferences')?30000:3000)),signal)
 try{return await load()}finally{reads.invalidate(owner,path.startsWith('/api/resumes')?[]:['/api/resumes','/api/resumes/candidate'])}
}
export function applicationUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null }
  catch { return null }
}
export async function apiDownload(path,token){
 const url=new URL(path,'http://local');url.searchParams.sort();const key=(token||'anonymous')+'\n'+url.pathname.replace(/\/$/,'')+url.search;reads.guard(key)
 const r=await fetch(base+path,{headers:{Authorization:'Bearer '+token}})
 if(!r.ok){const error=new ApiError(r.status,'EXPORT_FAILED','Resume export could not be completed');if(r.status===429){error.retryAt=retryAt(r.headers.get('Retry-After'));error.message=`Please wait until ${new Date(error.retryAt).toLocaleTimeString()} before exporting again.`;reads.cooldown(key,error)}throw error}
 return r.blob()
}
