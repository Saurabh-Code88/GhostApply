import { normalizeJob } from '../utils/jobDocument.js'
import { createProviderTransport, ProviderError, providerMessages } from './providerTransport.js'
export { ProviderError } from './providerTransport.js'
export function canonicalBoard(company) {
  if(!/^[a-z0-9_-]{1,80}$/.test(company?.token))throw new ProviderError('INVALID_RESPONSE')
  return { provider:'greenhouse', region:'global', token:company.token, key:`greenhouse:global:${company.token}` }
}
export function parseSupportedUrl(value) {
  try {
    if(typeof value!=='string'||value.length>2000||/[\\%]/.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value))return null
    const url=new URL(value)
    if(url.protocol!=='https:'||url.username||url.password||url.port||!['boards.greenhouse.io','job-boards.greenhouse.io'].includes(url.hostname))return null
    const match=url.pathname.match(/^\/([a-z0-9_-]{1,80})\/?$/)
    return match?canonicalBoard({token:match[1]}):null
  }catch{return null}
}
export function normalizeGreenhouse(raw,company) {
  const job=normalizeJob(raw,company), board=canonicalBoard(company)
  // The v3 fields/hash remain byte-for-byte unchanged; richer fields are internal.
  return {...job, provider:'greenhouse',region:'global',boardIdentity:board.key,
    employer:{name:company.name,provenance:'configured_verified_catalog'},
    hostedUrl:raw.absolute_url,applicationUrl:raw.absolute_url,
    locationMetadata:{primary:job.location,workplaceType:'unknown'},
    providerMetadata:{adapterVersion:1}}
}
function snapshotEvidence({raw,payload,bytes,identities,invalid,duplicateIdentities,identityComplete}) {
  const warnings=[]
  if(invalid)warnings.push('INVALID_RECORDS')
  if(duplicateIdentities)warnings.push('DUPLICATE_IDENTITIES')
  const total=payload.meta?.total
  if(total!==undefined&&(!Number.isSafeInteger(total)||total!==raw.length))warnings.push('REPORTED_TOTAL_MISMATCH')
  return {enumerationComplete:!warnings.includes('REPORTED_TOTAL_MISMATCH'),identityComplete,
    lifecycleAuthoritative:identityComplete&&!warnings.length,identities:[...identities],invalidRecords:invalid,
    duplicateIdentities,reportedTotal:Number.isSafeInteger(total)&&total>=0?total:null,pages:1,terminal:true,bytes,truncated:false,
    transportFailure:null,budgetFailure:null,storageFailure:false,consistencyWarnings:warnings}
}
export function createGreenhouse(options={}) {
  const {concurrency=2,maxRetainedChars=16*1024*1024}=options
  if(!Number.isInteger(maxRetainedChars)||maxRetainedChars<1||maxRetainedChars>16*1024*1024)throw new Error('Invalid retained document budget')
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>3)throw new Error('Greenhouse concurrency must be 1-3')
  const transport=createProviderTransport({...options,provider:'greenhouse'})
  async function envelope(company) {
    canonicalBoard(company)
    const result=await transport.json(`https://boards-api.greenhouse.io/v1/boards/${company.token}/jobs?content=true`)
    if(!result.payload||!Array.isArray(result.payload.jobs)||result.payload.jobs.length>10000)throw new ProviderError('INVALID_RESPONSE')
    return result
  }
  async function board(company){return (await envelope(company)).payload.jobs}
  async function retrieve(companies) {
    if(!Array.isArray(companies)||companies.length>25)throw new ProviderError('TOO_LARGE')
    // Worker pool also bounds normalization and memory; failures never discard another board.
    const results = new Array(companies.length); let next = 0, retainedCharacters = 0
    await Promise.all(Array.from({ length: Math.min(concurrency, companies.length) }, async () => {
      while (next < companies.length) {
        const i = next++, company = companies[i]; let heldCharacters=0, evidence=null
        try {
          const { payload, bytes } = await envelope(company), raw = payload.jobs, jobs = [], identities = new Set(); let invalid = 0, duplicateIdentities = 0
          let identityComplete = true
          for (const item of raw) {
            if (!Number.isSafeInteger(item?.id) || item.id <= 0) identityComplete = false
            else { const id = String(item.id); if (identities.has(id)) duplicateIdentities++; identities.add(id) }
          }
          evidence=snapshotEvidence({raw,payload,bytes,identities,invalid,duplicateIdentities,identityComplete})
          // Retain complete relevant documents only; irrelevant global vacancies never enter the owner queue.
          for (const item of raw) {
            let job;try { job=normalizeGreenhouse(item,company) } catch { invalid++;evidence.invalidRecords=invalid;continue }
            if(job.relevant){
              if(retainedCharacters+job.description.length>maxRetainedChars)throw new ProviderError('CAPACITY')
              retainedCharacters+=job.description.length;heldCharacters+=job.description.length;jobs.push(job)
            }
          }
          results[i] = { company: company.name, token: company.token, status: raw.length ? 'success' : 'empty', retrieved: raw.length, validRecords:raw.length-invalid, invalid, jobs, snapshot: snapshotEvidence({ raw, payload, bytes, identities, invalid, duplicateIdentities, identityComplete }) }
        } catch (error) {
          retainedCharacters-=heldCharacters
          const code = providerMessages[error.code] ? error.code : 'NETWORK'
          results[i] = { company: company.name, token: company.token, status: 'failed', retrieved: 0, invalid: 0, jobs: [], error: { code, message: providerMessages[code] }, snapshot: { ...evidence, enumerationComplete:false, identityComplete:evidence?.identityComplete??false, lifecycleAuthoritative:false, identities:evidence?.identities??[], invalidRecords:evidence?.invalidRecords??0, truncated:['CAPACITY','TOO_LARGE'].includes(code), transportFailure:code==='CAPACITY'?null:code, budgetFailure:code==='CAPACITY'?code:null, storageFailure:false, consistencyWarnings:[...(evidence?.consistencyWarnings??[]),code] } }
        }
      }
    }))
    return results
  }
  return { provider: 'greenhouse', parseSupportedUrl, canonicalBoard, validateBoard: async company => { const result = await retrieve([company]); return result[0] }, normalize: normalizeGreenhouse, board, retrieve }
}
