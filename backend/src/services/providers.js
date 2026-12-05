import { createGreenhouse } from './greenhouse.js'

// Only explicitly enabled public providers. No fallback to arbitrary HTTP URLs.
export function createProviderRegistry(options = {}) {
  const greenhouse = createGreenhouse(options)
  const adapters = Object.freeze({greenhouse})
  return Object.freeze({
    identifiers: Object.freeze(Object.keys(adapters)),
    get(provider) { if (!Object.hasOwn(adapters,provider)) throw new Error('Unsupported provider'); return adapters[provider] },
    identify(url) { return greenhouse.parseSupportedUrl(url) },
    retrieve(boards) { return greenhouse.retrieve(boards) }
  })
}
