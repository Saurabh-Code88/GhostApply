export async function executePipeline(userId, { hunt, match, checkReplies, logger = console }) {
  const summary = { status: 'running', sources: {}, jobsDiscovered: 0, jobsStored: 0 }
  let sourcingFailure
  try {
    const result = await hunt(userId)
    summary.sources = result.sources || {}
    summary.jobsDiscovered = result.total || 0
    summary.jobsStored = result.saved || 0
    summary.newJobIds = result.jobIds || []
  } catch (error) {
    sourcingFailure = true
    summary.sources = error.sources || { indeed: { status: 'failed' }, linkedin: { status: 'failed' } }
    summary.jobsDiscovered = error.total || 0
    summary.jobsStored = error.saved || 0
    summary.newJobIds = error.jobIds || []
    summary.sourcingError = 'Sourcing or database persistence failed'
  }
  let matchingFailure
  try {
    summary.matching = await match(userId, { freshJobIds: summary.newJobIds || [] })
  } catch (error) {
    matchingFailure = true
    summary.matching = error.summary || { status: 'failed', error: 'Matching failed' }
  }
  // Preserve existing reply checking; its failure must not erase matching results.
  try { summary.replies = await checkReplies(userId) }
  catch { summary.replies = { status: 'failed' } }
  summary.status = sourcingFailure || matchingFailure ? 'failed' :
    Object.values(summary.sources).some(source => (source.status === 'failed' || (source.status === 'skipped' && source.reason !== 'disabled'))) || summary.matching.status === 'degraded' || summary.replies.status === 'failed' ? 'degraded' : 'success'
  logger.log(JSON.stringify({ event: 'pipeline_summary', ...summary }))
  if (summary.status === 'failed') { const error = new Error('Pipeline completed with sourcing or matching failures'); error.summary = summary; throw error }
  return summary
}
