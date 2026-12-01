import { EmbeddingError, classifyEmbeddingError, reportEmbeddingError } from './embeddingErrors.js'
// Local inference is the default. Hosted inference is an explicit opt-in.
import axios from 'axios'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {embeddingWork} from '../services/embeddingWork.js'

export const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2'
const BACKEND_DIR = fileURLToPath(new URL('../../', import.meta.url))
const HF_API_URL = 'https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2/pipeline/feature-extraction'

export function embeddingCacheDir(environment = process.env) {
  return path.resolve(environment.EMBEDDING_CACHE_DIR ||
    (environment.DATA_DIR ? path.join(environment.DATA_DIR, 'models') : path.join(BACKEND_DIR, '.cache/models')))
}

export function validateEmbedding(values) {
  if ((!Array.isArray(values) && !ArrayBuffer.isView(values)) ||
      values.length !== 384 || !Array.from(values).every(value => typeof value === 'number' && Number.isFinite(value))) {
    throw new EmbeddingError('invalid_output')
  }
  return Array.from(values)
}

// Dependencies are injectable so tests never import ONNX or download a model.
export function createEmbeddingGenerator({
  loadTransformers = () => import('@huggingface/transformers'),
  post = (...args) => axios.post(...args),
  environment = process.env,
  logger = console,
} = {}) {
  let pipelinePromise = null

  function getPipeline({ localOnly = false } = {}) {
    if (!pipelinePromise) {
      pipelinePromise = Promise.resolve().then(async () => {
        const { pipeline, env } = await loadTransformers()
        env.cacheDir = embeddingCacheDir(environment)
        return pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8', session_options:{intraOpNumThreads:1,interOpNumThreads:1}, ...(localOnly ? { local_files_only: true } : {}) })
      }).catch(error => {
        pipelinePromise = null
        throw classifyEmbeddingError(error, 'model_load_failed')
      })
    }
    return pipelinePromise
  }

  async function generate(text) {
    const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 4000)
    const provider = environment.EMBEDDING_PROVIDER || 'local'
    if (provider === 'local') {
      const extractor = await getPipeline({localOnly:environment.NODE_ENV==='production'})
      const output = await embeddingWork(()=>extractor(cleaned, { pooling: 'mean', normalize: true }))
      return validateEmbedding(output?.data)
    }
    if (provider !== 'huggingface') throw new EmbeddingError('configuration')
    if (!environment.HUGGINGFACE_API_KEY) throw new EmbeddingError('configuration')
    const response = await post(HF_API_URL,
      { inputs: cleaned, options: { wait_for_model: true } },
      { headers: { Authorization: `Bearer ${environment.HUGGINGFACE_API_KEY}`, 'Content-Type': 'application/json' }, timeout: 30000 })
    const values = Array.isArray(response.data?.[0]) ? response.data[0] : response.data
    return validateEmbedding(values)
  }

  const generateEmbedding = async function generateEmbedding(text) {
    try {
      const embedding = await generate(text)
      logger.log(`Embedding succeeded: provider=${environment.EMBEDDING_PROVIDER || 'local'} dimensions=384`)
      return embedding
    } catch (error) {
      throw reportEmbeddingError(classifyEmbeddingError(error), line => logger.warn(line))
    }
  }
  generateEmbedding.getLocalPipeline = getPipeline
  return generateEmbedding
}

export const generateEmbedding = createEmbeddingGenerator()

// Compute cosine similarity between two vectors
export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0
  const dot = vecA.reduce((sum, a, i) => sum + a * vecB[i], 0)
  const magA = Math.sqrt(vecA.reduce((sum, a) => sum + a * a, 0))
  const magB = Math.sqrt(vecB.reduce((sum, b) => sum + b * b, 0))
  if (magA === 0 || magB === 0) return 0
  return dot / (magA * magB)
}

// Convert similarity (-1 to 1) to fit score (0–100)
export function similarityToScore(similarity) {
  // Clamp to [0, 1] first (cosine similarity is -1..1 but embeddings are usually >=0)
  const clamped = Math.max(0, Math.min(1, similarity))
  return Math.round(clamped * 100)
}

// NOTE: saveResumeEmbedding and saveJobEmbedding are defined in db/client.js
// (they use the correct ::vector cast for pgvector).
// Do NOT redefine them here — import from db/client.js instead.
