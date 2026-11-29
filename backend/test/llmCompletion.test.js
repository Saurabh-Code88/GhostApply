import test from 'node:test'
import assert from 'node:assert/strict'
import { completeWithContent } from '../src/utils/llmCompletion.js'

function client(choices) {
  const budgets = []
  return { budgets, chat: { completions: { create: async request => {
    budgets.push(request.max_tokens)
    return { choices: [choices.shift()] }
  } } } }
}

test('retries length-limited content with twice the budget', async () => {
  const groq = client([
    { finish_reason: 'length', message: { content: '{' } },
    { finish_reason: 'stop', message: { content: '{}' } },
  ])
  const result = await completeWithContent(groq, { max_tokens: 50 })
  assert.equal(result.choices[0].message.content, '{}')
  assert.deepEqual(groq.budgets, [2048, 4096])
})

test('fails clearly after two empty or null responses', async () => {
  const groq = client([
    { message: { content: null } },
    { message: { content: '  ' } },
  ])
  await assert.rejects(completeWithContent(groq, {}), /after retry/)
  assert.equal(groq.budgets.length, 2)
})

test('returns complete content without retry', async () => {
  const groq = client([{ finish_reason: 'stop', message: { content: 'hello' } }])
  await completeWithContent(groq, {})
  assert.equal(groq.budgets.length, 1)
})

test('request observer counts the bounded content retry', async () => {
  let requests = 0
  const groq = client([{ finish_reason: 'length', message: { content: '{' } }, { finish_reason: 'stop', message: { content: '{}' } }])
  await completeWithContent(groq, {}, { onRequest: () => { requests++ } })
  assert.equal(requests, 2)
})
