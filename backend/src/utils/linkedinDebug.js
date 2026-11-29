import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const defaultDirectory = fileURLToPath(new URL('../../.diagnostics/linkedin/', import.meta.url))
export async function directOperation(name, operation) {
  try { return await operation() }
  catch (error) { error.linkedinOperation ||= name; throw error }
}

export function sanitizedUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return '[non-http URL]'
    const pathname = url.pathname.split('/').map((part, index, parts) =>
      /token|password|secret|credential|session/i.test(parts[index - 1] || '') || part.length > 64 ? '[redacted]' : part).join('/')
    return `${url.origin}${pathname}`
  } catch { return '[unavailable URL]' }
}

export function sanitizedText(value) {
  return String(value || '').replace(/https?:\/\/[^\s<>"')]+/gi, sanitizedUrl)
    .replace(/\b(?:Bearer\s+)[\w.+\/-]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:[\w.-]*(?:token|password|secret|credential|api[_-]?key|cookie)[\w.-]*)\s*[=:]\s*[^\s,;]+/gi, '[credential redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[token redacted]')
    .replace(/\b(?:hf_|gsk_|sk-)[A-Za-z0-9_-]+\b/g, '[key redacted]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email redacted]').slice(0, 3000)
}

export function sanitizedStack(error) {
  // Exclude Playwright call-log payloads; retain the exception and actual frames.
  return String(error?.stack || error?.message || 'Unknown error').split('\n')
    .filter((line, index) => index === 0 || /^\s*at /.test(line))
    .slice(0, 14).map(line => sanitizedText(line)
      .replace(/(?:file:\/\/\/)?[A-Za-z]:[\\/].*?[\\/](?=[\w.-]+\.[cm]?js:\d)/g, '')).join('\n')
}

export function failureOrigin(error) {
  if (error?.code === 'NAVIGATION_EPOCH_CHANGED') return 'navigation_guard'
  if (error?.code === 'SOURCE_RESTRICTED') return 'access_guard'
  return error?.linkedinOperation ? 'playwright_operation' : 'application'
}

export function createLinkedInDebug(page, { enabled = process.env.LINKEDIN_DEBUG === 'true',
  directory = defaultDirectory, emit, screenshot = true } = {}) {
  if (!enabled) return { operation: directOperation, navigation() {}, state: async () => {}, failure: async () => {}, close: async () => {} }
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`
  let write = emit
  if (!write) {
    try {
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      const logPath = path.join(directory, `${runId}.jsonl`)
      write = record => appendFileSync(logPath, `${JSON.stringify(record)}\n`, { mode: 0o600 })
      console.warn(JSON.stringify({ event: 'linkedin_debug_enabled', directory, runId }))
    } catch { write = () => {}; console.warn('LinkedIn debug files unavailable; discovery behavior is unchanged') }
  }
  const record = (event, fields = {}) => {
    try { write({ timestamp: new Date().toISOString(), event, ...fields }) } catch { /* Diagnostics cannot abort discovery. */ }
  }
  const operation = async (name, execute) => {
    record('operation_start', { operation: name })
    try { const result = await execute(); record('operation_complete', { operation: name }); return result }
    catch (error) {
      error.linkedinOperation ||= name
      record('operation_exception', { operation: name, origin: failureOrigin(error), stack: sanitizedStack(error) })
      throw error
    }
  }
  const pending = new Set()
  const response = result => {
    let request
    try {
      request = result.request()
      if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return
      record('document_response', { url: sanitizedUrl(result.url()), status: result.status(),
        redirectedFrom: request.redirectedFrom() ? sanitizedUrl(request.redirectedFrom().url()) : null })
      if (result.status() >= 300 && result.status() < 400) {
        const task = Promise.resolve().then(async () => {
          const location = await probe('response.location', () => result.headerValue('location'))
          if (location) record('http_redirect', { from: sanitizedUrl(result.url()), to: sanitizedUrl(new URL(location, result.url()).href), status: result.status() })
        }).catch(() => {}).finally(() => pending.delete(task))
        pending.add(task)
      }
    } catch { record('document_response_unavailable') }
  }
  page.on('response', response)
  const probe = async (name, execute) => {
    let timer
    try {
      return await Promise.race([Promise.resolve().then(execute), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Diagnostic probe timeout')), 2000) })])
    } catch { record('probe_unavailable', { probe: name }); return null }
    finally { clearTimeout(timer) }
  }
  const state = async () => {
    const title = await probe('page.title', () => page.title())
    const cards = await probe('job_cards.count', () => page.locator('.job-search-card').count())
    const body = await probe('restriction_text', () => page.locator('body').innerText({ timeout: 1500 }))
    const captcha = await probe('captcha.visible', () => page.locator('iframe[src*="captcha"]:visible, [class*="captcha"]:visible').first().isVisible())
    const loginForm = await probe('login_form.visible', () => page.locator('form[action*="login"]:visible').first().isVisible())
    // Only booleans leave the page-text probe; never serialize body text.
    const result = { url: sanitizedUrl(page.url()), title: title === null ? null : sanitizedText(title), jobCards: cards,
      loginWall: /\/(login|authwall|checkpoint|challenge)(?:[/?]|$)/i.test(page.url()) || loginForm === true || /sign in to continue|session (?:has )?expired/i.test(body || ''),
      captcha: captcha === true || /captcha|verify you are human/i.test(body || ''),
      accessRestriction: /access denied|unusual traffic|security verification/i.test(body || ''),
      restrictionProbeComplete: body !== null && captcha !== null && loginForm !== null }
    record('page_state', result)
    return result
  }
  let failures = 0
  return { operation,
    navigation: frame => {
      try { record('main_frame_navigation', { url: sanitizedUrl(frame.url()) }) }
      catch { record('main_frame_navigation_unavailable') }
    }, state,
    failure: async (error, details, originalError = error) => {
      record('failure', { ...details, origin: failureOrigin(error), operation: error.linkedinOperation || null, stack: sanitizedStack(error),
        original: { origin: failureOrigin(originalError), operation: originalError.linkedinOperation || null, stack: sanitizedStack(originalError) } })
      const observed = await state()
      if (screenshot) {
        try {
          const filename = `${runId}-failure-${++failures}.png`
          await page.screenshot({ path: path.join(directory, filename), timeout: 3000, fullPage: false,
            animations: 'disabled', caret: 'hide', mask: [page.locator('input, textarea, [contenteditable]')] })
          record('failure_screenshot', { filename })
        } catch { record('failure_screenshot_unavailable') }
      }
      return observed
    },
    close: async () => { page.off('response', response); await Promise.allSettled([...pending]) }
  }
}
