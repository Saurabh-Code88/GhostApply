import { assertSourceAccess, sourceReason } from './sourceRun.js'

export function sourceFlags(env = process.env, { linkedinOnly = false } = {}) {
  const flag = (name, fallback) => {
    if (env[name] === undefined || env[name] === '') return fallback
    if (!['true', 'false'].includes(env[name])) throw new Error(`${name} must be true or false`)
    return env[name] === 'true'
  }
  return { linkedin: flag('LINKEDIN_ENABLED', true), indeed: !linkedinOnly && flag('INDEED_ENABLED', false) }
}

// Locators resolve against the current document; no ElementHandle survives navigation.
export async function linkedInSnapshot(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 15000 })
  await assertSourceAccess(page)
  await page.waitForFunction(() => {
    const text = document.body?.innerText || ''
    const cardsReady = Array.from(document.querySelectorAll('.job-search-card')).some(card =>
      card.querySelector('.base-search-card__title')?.textContent?.trim() && card.querySelector('a.base-card__full-link[href]'))
    const empty = document.querySelector('.jobs-search-no-results-banner')
    return cardsReady || (empty && empty.getClientRects().length > 0) ||
      /no (?:matching )?jobs found|no results found|sign in to continue|security verification|verify you are human|access denied|captcha/i.test(text)
  }, null, { timeout: 15000 })
  await assertSourceAccess(page)
  const jobs = await page.locator('.job-search-card').evaluateAll(cards => {
    return Array.from(cards).map(card => {
      const titleEl = card.querySelector('.base-search-card__title')
      const companyEl = card.querySelector('.base-search-card__subtitle')
      const locationEl = card.querySelector('.job-search-card__location')
      const linkEl = card.querySelector('a.base-card__full-link')
      const timeEl = card.querySelector('time')

      const cardText = card.innerText?.toLowerCase() || ''
      const isClosed = cardText.includes('no longer accepting applications')

      return {
        title: titleEl?.innerText?.trim() || '',
        company: companyEl?.innerText?.trim() || '',
        location: locationEl?.innerText?.trim() || '',
        url: linkEl?.href || '',
        description: '',
        postedAt: timeEl?.getAttribute('datetime') || null,
        source: 'linkedin',
        isClosed
      }
    }).filter(job =>
      job.title
      && job.url
      && !job.isClosed
      && !/\b(manager|lead|senior|principal|staff|architect|director|head)\b/i.test(job.title)
    )
  })
  // An empty unknown/loading document is a failure, never a claimed zero-result run.
  if (!jobs.length && !await page.locator('.job-search-card').count()) {
    const text = await page.locator('body').innerText({ timeout: 5000 })
    if (!/no (?:matching )?jobs found|no results found/i.test(text) && !await page.locator('.jobs-search-no-results-banner').first().isVisible()) {
      throw new Error('LinkedIn result layout unavailable')
    }
  }
  await assertSourceAccess(page)
  return jobs
}

export async function discoverLinkedIn(page, keywords, { relevant = () => true, normalize = value => value,
  snapshot = linkedInSnapshot } = {}) {
  const jobs = new Map()
  let navigations = 0
  let navigationAttempts = 0
  const navigation = frame => { if (frame === page.mainFrame()) navigations++ }
  page.on('framenavigated', navigation)
  let phase = 'navigation'
  try {
    for (const keyword of keywords) {
      const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(keyword)}&location=India&f_TPR=r86400&f_E=1,2`
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          phase = 'navigation'
          navigationAttempts++
          const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
          await assertSourceAccess(page, response)
          for (let scroll = 0; scroll <= 4; scroll++) {
            phase = 'readiness_and_extraction'
            const epoch = navigations
            const found = await snapshot(page)
            if (epoch !== navigations) throw new Error('Execution context was destroyed during navigation')
            for (const job of found.filter(relevant)) {
              const canonical = normalize(job.url)
              jobs.set(canonical, { ...job, url: canonical })
            }
            if (!found.length) break
            if (scroll < 4) {
              await page.mouse.wheel(0, 800)
              await page.waitForTimeout(500)
            }
          }
          break
        } catch (error) {
          // A redirect during readiness may surface as a timeout/context error.
          // Recheck access before deciding whether navigation can be retried.
          let failure = error
          try { await assertSourceAccess(page) }
          catch (accessError) { if (accessError.code === 'SOURCE_RESTRICTED') failure = accessError }
          const reason = sourceReason(failure)
          if (attempt < 2 && ['timeout', 'context_destroyed', 'network', 'server_error'].includes(reason)) continue
          failure.retryExhausted = true
          throw failure
        }
      }
    }
    return [...jobs.values()]
  } catch (error) {
    error.partialJobs = [...jobs.values()]
    error.diagnostic = { phase, navigations, navigationAttempts, reason: sourceReason(error) }
    console.warn(JSON.stringify({ event: 'linkedin_source_failure', ...error.diagnostic }))
    throw error
  } finally { page.off('framenavigated', navigation) }
}
