import { generateEmbedding, validateEmbedding } from '../utils/embeddings.js'
import { HttpError } from '../utils/httpError.js'
import { ragConfig } from '../config/rag.js'
import { embeddingWork } from './embeddingWork.js'
export function validateUnitVector(value) {
  const vector = validateEmbedding(value), norm = Math.sqrt(vector.reduce((sum, x) => sum + x*x, 0))
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > 0.001) throw new HttpError(422, 'INVALID_VECTOR', 'A normalized nonzero 384-dimensional vector is required')
  return vector
}
export function createRagEmbeddings({ config = ragConfig(), getPipeline = () => generateEmbedding.getLocalPipeline({ localOnly: true }), lowPriority = false } = {}) {
  let tokenizerPromise
  const pipeline = async () => {
    try { return await getPipeline() } catch { throw new HttpError(503, 'RAG_MODEL_UNAVAILABLE', 'Local embedding model is unavailable; populate its cache and retry') }
  }
  const tokenizer = async () => {
    if (!tokenizerPromise) tokenizerPromise = pipeline().then(extractor => {
      if (!extractor.tokenizer?.encode || extractor.tokenizer.model_max_length < config.contextTokens) throw new Error('Incompatible tokenizer')
      return extractor.tokenizer
    }).catch(error => { tokenizerPromise = null; throw error instanceof HttpError ? error : new HttpError(503, 'RAG_MODEL_UNAVAILABLE', 'Local tokenizer is incompatible with the indexing profile') })
    return tokenizerPromise
  }
  async function embed(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > config.maxChunkChars) throw new HttpError(400, 'INVALID_QUERY', 'Embedding text must be nonempty and within the supported size')
    const tokens = await tokenizer()
    if (tokens.encode(text, { add_special_tokens: true }).length > config.contextTokens) throw new HttpError(400, 'QUERY_TOO_LONG', 'Text exceeds the 256-token embedding context; shorten it instead of truncating')
    try {
      const extractor = await pipeline()
      const output = await embeddingWork(() => extractor(text, { pooling: 'mean', normalize: true }), lowPriority, config.concurrency)
      return validateUnitVector(output?.data)
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(503, 'RAG_INFERENCE_FAILED', 'Local embedding inference failed; retry indexing later')
    }
  }
  async function embedBatch(texts) {
    if (!Array.isArray(texts) || !texts.length || texts.length > config.batchSize) throw new HttpError(400, 'INVALID_BATCH', 'Embedding batch exceeds the configured limit')
    const result = new Array(texts.length); let next = 0, failure
    // Drain in-flight work before returning an error; never leave inference running in the background.
    await Promise.all(Array.from({ length: Math.min(config.concurrency, texts.length) }, async () => {
      while (next < texts.length && !failure) { const index = next++; try { result[index] = await embed(texts[index]) } catch (error) { failure ||= error } }
    }))
    if (failure) throw failure
    return result
  }
  return { tokenizer, embed, embedBatch }
}
