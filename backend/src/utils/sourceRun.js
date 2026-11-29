export class SourceRestriction extends Error {
  constructor(reason) { super('Source access restricted'); this.reason = reason; this.code = 'SOURCE_RESTRICTED' }
}

export function sourceReason(error) {
  if (error?.code === 'SOURCE_RESTRICTED') return error.reason
  if (error?.code === 'NAVIGATION_EPOCH_CHANGED') return 'navigation_epoch_changed'
  if (/timeout/i.test(error?.name || '') || /timeout|timed out/i.test(error?.message || '')) return 'timeout'
  if (/execution context was destroyed|cannot find context|frame was detached/i.test(error?.message || '')) return 'context_destroyed'
  if (/net::ERR_|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/.test(`${error?.code} ${error?.message}`)) return 'network'
  if (error?.code === 'SOURCE_SERVER_ERROR') return 'server_error'
  return 'scraper_error'
}

export async function assertSourceAccess(page, response, operation = (_name, execute) => execute()) {
  const status = response?.status?.()
  if ([401, 403, 429].includes(status)) throw new SourceRestriction(status === 429 ? 'rate_limited' : 'access_denied')
  if (status >= 500) { const error = new Error('Source server unavailable'); error.code = 'SOURCE_SERVER_ERROR'; throw error }
  const url = page.url()
  if (/\/(login|authwall|checkpoint|challenge)(?:[/?]|$)/i.test(url)) throw new SourceRestriction('login_wall')
  const restricted = await operation('access.restrictionLocator.isVisible', () => page.locator('iframe[src*="captcha"]:visible, [class*="captcha"]:visible, form[action*="login"]:visible').first().isVisible()) ||
    /captcha|verify you are human|unusual traffic|access denied|security verification|sign in to continue|session (?:has )?expired/i.test(
      await operation('access.body.innerText', () => page.locator('body').innerText({ timeout: 5000 })))
  if (restricted) throw new SourceRestriction('access_restricted')
}

export async function withSourcePage(launch, operation) {
  let browser
  let context
  try {
    browser = await launch()
    context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'en-IN', timezoneId: 'Asia/Kolkata' })
    return await operation(await context.newPage())
  } finally {
    try { await context?.close() } catch { /* Browser close below also releases contexts. */ }
    try { await browser?.close() } catch { console.warn('Source browser cleanup failed') }
  }
}

export async function runSources(sources, { sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const results = {}
  const jobs = []
  for (const [name, run] of Object.entries(sources)) {
    if (!run) { results[name] = { status: 'skipped', discovered: 0, reason: 'disabled', attempts: 0 }; continue }
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const found = await run()
        jobs.push(...found)
        results[name] = { status: found.length ? 'success' : 'empty', discovered: found.length, attempts: attempt }
        break
      } catch (error) {
        const partial = error.partialJobs || []
        const reason = sourceReason(error)
        if (attempt === 1 && !error.retryExhausted && !partial.length && ['timeout', 'context_destroyed', 'network', 'server_error'].includes(reason)) {
          await sleep(1000)
          continue
        }
        jobs.push(...partial)
        results[name] = { status: error.code === 'SOURCE_RESTRICTED' ? 'skipped' : 'failed', reason, discovered: partial.length, attempts: attempt, ...(error.diagnostic ? { diagnostic: error.diagnostic } : {}) }
        break
      }
    }
  }
  return { jobs, sources: results }
}
