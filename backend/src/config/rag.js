import { createHash } from 'node:crypto'
import { EMBEDDING_MODEL } from '../utils/embeddings.js'
export const RAG_DIMENSION = 384
export function ragConfig(env = process.env) {
  const integer = (name, fallback, min, max) => {
    const raw = env[name] ?? String(fallback)
    if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) throw new Error(`Invalid ${name}`)
    return Number(raw)
  }
  const chunkTokens = integer('RAG_CHUNK_TOKENS', 224, 64, 256)
  const overlapTokens = integer('RAG_OVERLAP_TOKENS', 24, 0, Math.min(64, Math.floor(chunkTokens / 3)))
  const concurrency = integer('RAG_EMBEDDING_CONCURRENCY', 1, 1, 2)
  const batchSize = integer('RAG_EMBEDDING_BATCH_SIZE', 4, 1, 8)
  const modelVersion = env.RAG_EMBEDDING_VERSION || 'minilm-l6-q8-mean-l2-v1'
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(modelVersion)) throw new Error('Invalid RAG_EMBEDDING_VERSION')
  const profile = { model: EMBEDDING_MODEL, modelVersion, dtype: 'q8', pooling: 'mean', normalize: true,
    dimension: RAG_DIMENSION, contextTokens: 256, chunkTokens, overlapTokens,
    preprocessing: 'plain-paragraphs-nfc-v1', chunking: 'paragraph-token-window-v1', transformers: '3.8.1', maxChunkChars: 8192 }
  const processingVersion = 'rag-v1-' + createHash('sha256').update(JSON.stringify(profile)).digest('hex')
  return Object.freeze({ ...profile, processingVersion, concurrency, batchSize })
}
