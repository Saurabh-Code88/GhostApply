// Shared Playwright launch options for local + Docker/Railway
import { chromium } from 'playwright'

/**
 * Launch Chromium with production-safe defaults.
 * Uses PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH when set (system Chromium in Docker).
 */
export async function launchBrowser(overrides = {}) {
  const { headless, args = [], ...rest } = overrides

  return chromium.launch({
    headless:
      headless !== undefined
        ? !!headless
        : process.env.PLAYWRIGHT_HEADLESS !== 'false',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      ...args,
    ],
    ...rest,
  })
}
