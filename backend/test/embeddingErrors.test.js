import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmbeddingGenerator } from '../src/utils/embeddings.js'
import { embedSavedResume } from '../src/utils/resumeEmbedding.js'

function logger() { return { lines: [], log() {}, warn(line) { this.lines.push(line) } } }
test('quota, network, model loading and invalid outputs use safe categories', async () => {
  for (const [error, category] of [[{ response: { status: 402 } }, 'provider_quota'], [{ code: 'ETIMEDOUT' }, 'network']]) {
    const log = logger()
    const generate = createEmbeddingGenerator({ environment: { EMBEDDING_PROVIDER: 'huggingface', HUGGINGFACE_API_KEY: 'test-placeholder' },
      post: async () => { throw { ...error, message: 'secret-bearing-url-do-not-print' } }, logger: log })
    await assert.rejects(generate('text'), failure => failure.category === category)
    assert.equal(log.lines.length, 1)
    assert.ok(!log.lines[0].includes('secret-bearing'))
  }
  for (const [loader, category] of [[async () => { throw new Error('missing package') }, 'model_load_failed'],
    [async () => ({ env: {}, pipeline: async () => async () => ({ data: [1] }) }), 'invalid_output']]) {
    const log = logger()
    await assert.rejects(createEmbeddingGenerator({ environment: {}, loadTransformers: loader, logger: log })('text'), error => error.category === category)
    assert.equal(log.lines.length, 1)
  }
})
test('one shared initialization failure is logged only once', async () => {
  const log = logger()
  const generate = createEmbeddingGenerator({ environment: {}, logger: log, loadTransformers: async () => { throw new Error('missing model') } })
  await Promise.allSettled([generate('one'), generate('two')])
  assert.equal(log.lines.length, 1)
})
test('saved resume reports readiness and clears the old vector before generation', async () => {
  const order = []
  const result = await embedSavedResume({ text: 'resume', clear: async () => order.push('clear'),
    generate: async () => { order.push('generate'); return Array(384).fill(0) },
    save: async () => order.push('save'), logger: logger() })
  assert.deepEqual(order, ['clear', 'generate', 'save'])
  assert.equal(result.embeddingReady, true)
})
test('failed generation or persistence never reports ready or logs raw errors', async () => {
  const log = logger()
  const result = await embedSavedResume({ text: 'resume', clear: async () => {}, generate: async () => Array(384).fill(0),
    save: async () => { throw new Error('private connection URL') }, logger: log })
  assert.equal(result.embeddingReady, false)
  assert.equal(result.embeddingErrorCategory, 'storage_failed')
  assert.equal(log.lines.length, 1)
  assert.ok(!result.embeddingError.includes('private'))
})
