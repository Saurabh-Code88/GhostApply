import { normalizeJob } from '../utils/jobDocument.js'

export class ProviderError extends Error {
  constructor(code) { super(code); this.code = code }
}
// Shared across users within this instance. Only three actual requests, including body reads.
let running = 0, blockedUntil = 0
const waiters = []
async function limited(work) {
  if (running >= 3) { if (waiters.length >= 100) throw new ProviderError('BUSY'); await new Promise(resolve => waiters.push(resolve)) }
  else running++
  try { return await work() }
  finally { const next = waiters.shift(); if (next) next(); else running-- }
}
const messages = { CAPACITY: 'Fetch document budget exceeded; this board was not ingested. Retry with fewer configured boards', TIMEOUT: 'Public board request timed out', NETWORK: 'Public board could not be reached', RATE_LIMITED: 'Provider rate limit; retry later', HTTP_ERROR: 'Public board returned an unsuccessful status', INVALID_RESPONSE: 'Public board response is invalid', TOO_LARGE: 'Public board exceeded the response limit', BUSY: 'Provider request queue is busy' }
export function createGreenhouse({ request = fetch, now = Date.now, timeoutMs = 15000, concurrency = 2, maxRetainedChars = 16 * 1024 * 1024, cooldown = { get: () => blockedUntil, set: value => { blockedUntil = value } } } = {}) {
  if(!Number.isInteger(maxRetainedChars)||maxRetainedChars<1||maxRetainedChars>16*1024*1024)throw new Error('Invalid retained document budget')
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>3)throw new Error('Greenhouse concurrency must be 1-3')
  async function board(company) {
    if (!/^[a-z0-9_-]{1,80}$/.test(company.token)) throw new ProviderError('INVALID_RESPONSE')
    return limited(async () => {
      if (now() < cooldown.get()) throw new ProviderError('RATE_LIMITED')
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await request(`https://boards-api.greenhouse.io/v1/boards/${company.token}/jobs?content=true`, { signal: controller.signal, redirect: 'error', headers: { Accept: 'application/json' } })
        if (response.status === 429) {
          const retry = response.headers.get('retry-after'), seconds = Number(retry)
          const delay = retry && Number.isFinite(seconds) ? Math.max(1, seconds) * 1000 : Math.max(60000, Date.parse(retry) - now() || 0)
          cooldown.set(Math.max(cooldown.get(), now() + delay)); await response.body?.cancel(); throw new ProviderError('RATE_LIMITED')
        }
        if (response.status !== 200) { await response.body?.cancel(); throw new ProviderError('HTTP_ERROR') }
        if (!/application\/json/i.test(response.headers.get('content-type') || '')) throw new ProviderError('INVALID_RESPONSE')
        const parts = []; let bytes = 0
        if (Number(response.headers.get('content-length')) > 32 * 1024 * 1024) throw new ProviderError('TOO_LARGE')
        for await (const chunk of response.body) { bytes += chunk.length; if (bytes > 32 * 1024 * 1024) throw new ProviderError('TOO_LARGE'); parts.push(chunk) }
        let payload
        try { payload = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { throw new ProviderError('INVALID_RESPONSE') }
        if (!payload || !Array.isArray(payload.jobs) || payload.jobs.length > 10000) throw new ProviderError('INVALID_RESPONSE')
        return payload.jobs
      } catch (error) {
        if (error instanceof ProviderError) throw error
        throw new ProviderError(controller.signal.aborted ? 'TIMEOUT' : 'NETWORK')
      } finally { clearTimeout(timer); controller.abort() }
    })
  }
  async function retrieve(companies) {
    if(!Array.isArray(companies)||companies.length>25)throw new ProviderError('TOO_LARGE')
    // Worker pool also bounds normalization and memory; failures never discard another board.
    const results = new Array(companies.length); let next = 0, retainedCharacters = 0
    await Promise.all(Array.from({ length: Math.min(concurrency, companies.length) }, async () => {
      while (next < companies.length) {
        const i = next++, company = companies[i]; let heldCharacters=0
        try {
          const raw = await board(company), jobs = []; let invalid = 0
          // Retain complete relevant documents only; irrelevant global vacancies never enter the owner queue.
          for (const item of raw) {
            let job;try { job=normalizeJob(item,company) } catch { invalid++;continue }
            if(job.relevant){
              if(retainedCharacters+job.description.length>maxRetainedChars)throw new ProviderError('CAPACITY')
              retainedCharacters+=job.description.length;heldCharacters+=job.description.length;jobs.push(job)
            }
          }
          results[i] = { company: company.name, token: company.token, status: raw.length ? 'success' : 'empty', retrieved: raw.length, validRecords:raw.length-invalid, invalid, jobs }
        } catch (error) {
          retainedCharacters-=heldCharacters
          const code = messages[error.code] ? error.code : 'NETWORK'
          results[i] = { company: company.name, token: company.token, status: 'failed', retrieved: 0, invalid: 0, jobs: [], error: { code, message: messages[code] } }
        }
      }
    }))
    return results
  }
  return { board, retrieve }
}
