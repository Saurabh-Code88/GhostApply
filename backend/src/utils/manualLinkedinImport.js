import { pipelineUserId } from './pipelineUser.js'

function invalid(message, status = 400) {
  const error = new Error(message)
  error.status = status
  error.code = 'MANUAL_IMPORT_INVALID'
  return error
}

export function validateLinkedInImport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('Provide job details')
  const text = (name, max, required = true) => {
    const value = input[name]
    if (value === undefined && !required) return ''
    if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
      throw invalid(`Invalid ${name} (maximum ${max} characters)`)
    }
    return value.trim()
  }
  let url
  try { url = new URL(text('url', 2000)) } catch { throw invalid('Provide an original HTTPS LinkedIn job URL') }
  const id = url.pathname.match(/^\/jobs\/view\/(?:[^/]*-)?([0-9]+)\/?$/)?.[1]
  if (url.protocol !== 'https:' || !/^(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(url.hostname) ||
      url.username || url.password || url.port || !id) throw invalid('Provide an original HTTPS LinkedIn /jobs/view/ URL')
  return { title: text('title', 200), company: text('company', 200), description: text('description', 20000),
    location: text('location', 300, false), url: `https://www.linkedin.com/jobs/view/${id}/`, source: 'linkedin' }
}

// All network-free import logic reuses the same persistence and matching services as Hunt.
export async function importLinkedInJob(input, suppliedUserId, { prisma, saveJobs, match }) {
  const userId = pipelineUserId(suppliedUserId)
  const job = validateLinkedInImport(input)
  const existing = await prisma.job.findFirst({ where: { userId, url: job.url }, select: { id: true } })
  const stored = existing ? { saved: 0, skipped: 1, jobIds: [existing.id] } : await saveJobs([job], userId)
  if (!stored.jobIds.length) throw invalid('Job was not imported: it is a duplicate or does not meet the existing job eligibility rules', 409)
  try {
    const matching = await match(userId, { freshJobIds: stored.jobIds })
    return { imported: !existing, jobId: stored.jobIds[0], saved: stored.saved, matching,
      message: 'Job stored. Matching completed; check the matching summary for eligibility and embedding failures.' }
  } catch (error) {
    return { imported: !existing, jobId: stored.jobIds[0], saved: stored.saved, matching: error.summary || { status: 'failed' },
      error: 'Job stored, but matching did not complete. Check your resume, embeddings and database; retry Match.' }
  }
}
