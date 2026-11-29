const messages = {
  model_load_failed: 'Local embedding model could not be loaded. Install the dependency and check model cache access, then retry.',
  provider_quota: 'HuggingFace embedding credits are exhausted (HTTP 402). Select local embeddings or replenish provider credits.',
  network: 'Embedding resources could not be reached. Check connectivity or populate the local model cache, then retry.',
  invalid_output: 'Embedding output must contain exactly 384 finite numbers.',
  configuration: 'Select EMBEDDING_PROVIDER=local or configure the huggingface provider and its API key.',
  inference_failed: 'Embedding inference failed. Retry or check local model availability.',
  storage_failed: 'Resume was saved, but its embedding could not be stored. Check database readiness and retry.',
}

export class EmbeddingError extends Error {
  constructor(category) {
    super(messages[category] || messages.inference_failed)
    this.name = 'EmbeddingError'
    this.category = category
    this.reported = false
  }
}

export function classifyEmbeddingError(error, fallback = 'inference_failed') {
  if (error instanceof EmbeddingError) return error
  if (error?.response?.status === 402 || error?.status === 402) return new EmbeddingError('provider_quota')
  if (['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN'].includes(error?.code) ||
      /fetch failed|network|timed? ?out/i.test(error?.message || '')) return new EmbeddingError('network')
  return new EmbeddingError(fallback)
}

export function reportEmbeddingError(error, logger = console.warn) {
  if (!error.reported) {
    logger(`Embedding failed [${error.category}]: ${error.message}`)
    error.reported = true
  }
  return error
}
