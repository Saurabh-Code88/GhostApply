import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmbeddingGenerator, validateEmbedding, embeddingCacheDir, EMBEDDING_MODEL } from '../src/utils/embeddings.js'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const vector = () => new Float32Array(384).fill(0.5)
test('local calls share one lazy quantized pipeline and normalize/truncate input', async () => {
  let loads = 0
  const settings = {}
  const generate = createEmbeddingGenerator({ environment: { DATA_DIR: 'test-data' }, loadTransformers: async () => ({
    env: settings,
    pipeline: async (task, model, options) => {
      loads++
      assert.equal(task, 'feature-extraction')
      assert.equal(model, EMBEDDING_MODEL)
      assert.deepEqual(options, { dtype: 'q8', session_options:{intraOpNumThreads:1,interOpNumThreads:1} })
      return async (text, callOptions) => {
        assert.equal(text.length, 4000)
        assert.ok(text.startsWith('hello world '))
        assert.deepEqual(callOptions, { pooling: 'mean', normalize: true })
        return { data: vector() }
      }
    },
  }) })
  const results = await Promise.all([generate(' hello \n world ' + 'x'.repeat(5000)), generate('hello world ' + 'x'.repeat(5000))])
  assert.equal(loads, 1)
  assert.equal(settings.cacheDir, path.resolve('test-data/models'))
  assert.equal(Array.isArray(results[0]), true)
  assert.equal(results[0].length, 384)
})
test('failed initialization resets the shared promise for a later retry', async () => {
  let calls = 0
  const generate = createEmbeddingGenerator({ environment: {}, loadTransformers: async () => {
    if (++calls === 1) throw new Error('mock failure')
    return { env: {}, pipeline: async () => async () => ({ data: vector() }) }
  } })
  await assert.rejects(generate('text'), /could not be loaded/)
  assert.equal((await generate('text')).length, 384)
  assert.equal(calls, 2)
})
test('validates exact dimension and finite number types', () => {
  for (const values of [[], Array(383).fill(0), Array(385).fill(0), Array(384).fill(NaN), Array(384).fill(Infinity), Array(384).fill('1'), null]) {
    assert.throws(() => validateEmbedding(values), /384 finite/)
  }
})
test('hosted provider is explicit and does not initialize the local model', async () => {
  const generate = createEmbeddingGenerator({
    environment: { EMBEDDING_PROVIDER: 'huggingface', HUGGINGFACE_API_KEY: 'unit-test-placeholder' },
    loadTransformers: () => assert.fail('local model should not load'),
    post: async () => ({ data: [Array(384).fill(0.1)] }),
  })
  assert.equal((await generate('text')).length, 384)
})
test('cache override and backend-relative default do not depend on cwd', () => {
  assert.equal(embeddingCacheDir({ EMBEDDING_CACHE_DIR: 'custom-cache' }), path.resolve('custom-cache'))
  assert.equal(embeddingCacheDir({}),fileURLToPath(new URL('../.cache/models',import.meta.url)))
})

test('default local provider never calls hosted inference; unknown providers fail safely', async () => {
  const generate = createEmbeddingGenerator({ environment: {}, logger: { log() {}, warn() {} },
    post: () => assert.fail('hosted inference must not run by default'),
    loadTransformers: async () => ({ env: {}, pipeline: async () => async () => ({ data: vector() }) }),
  })
  await generate('local text')
  await assert.rejects(createEmbeddingGenerator({ environment: { EMBEDDING_PROVIDER: 'unknown' },
    logger: { log() {}, warn() {} } })('text'), error => error.category === 'configuration')
})
