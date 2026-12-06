const base = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '')
export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
export async function apiRequest(path, { token, signal, body, ...options } = {}) {
  const headers = { ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
  const response = await fetch(`${base}${path}`, { ...options, signal, headers,
    ...(body !== undefined ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) })
  let data
  try { data = await response.json() }
  catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Server returned an invalid response')
  }
  if (!response.ok) { const error = new ApiError(response.status, data.error?.code || 'REQUEST_FAILED', data.error?.message || (data.summary ? 'Greenhouse fetch failed; see company results' : 'Request could not be completed')); error.summary = data.summary; throw error }
  return data
}
export function applicationUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null }
  catch { return null }
}
export async function apiDownload(path,token){const r=await fetch(base+path,{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw new ApiError(r.status,'EXPORT_FAILED','Resume export could not be completed');return r.blob()}
