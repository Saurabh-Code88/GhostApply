import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLlmJson, fitSchema, profileSchema, hiringSchema } from '../src/utils/llmJson.js'

const fit = { score: 72, matchedSkills: ['Node.js'], missingSkills: [], reason: 'Good fit', talkingPoint: 'API' }

test('parses valid JSON and JSON surrounded by prose', () => {
  assert.deepEqual(parseLlmJson(JSON.stringify(fit), fitSchema), fit)
  assert.deepEqual(parseLlmJson(`Here is the result: ${JSON.stringify(fit)} done.`, fitSchema), fit)
})
test('uses only the first object when multiple objects occur', () => {
  assert.deepEqual(parseLlmJson('{"a":1} {"a":2}'), { a: 1 })
})
test('respects nested objects and braces/escaped quotes inside strings', () => {
  const object = { inner: { text: 'a } { "quoted" \\ path' } }
  assert.deepEqual(parseLlmJson(JSON.stringify(object)), object)
})
test('rejects truncated JSON, invalid JSON, empty and nonstring input', () => {
  for (const input of ['{"a":', '{broken}', '', 'no object', null, undefined]) {
    assert.equal(parseLlmJson(input), null)
  }
})
test('rejects missing and wrong field types or scores outside range', () => {
  for (const value of [{ ...fit, score: '72' }, { ...fit, score: 101 }, { ...fit, matchedSkills: [1] }, { score: 72 }]) {
    assert.equal(parseLlmJson(JSON.stringify(value), fitSchema), null)
  }
})
test('validates profile and hiring schemas', () => {
  assert.ok(parseLlmJson(JSON.stringify({ roles: [], skills: [], experienceLevel: 'fresher', searchKeywords: [] }), profileSchema))
  assert.equal(parseLlmJson('{"isHiring":"true"}', hiringSchema), null)
  assert.ok(parseLlmJson(JSON.stringify({ isHiring: true, confidence: 'high', roleMentioned: '', companyName: '', location: '', keyRequirements: '', description: '' }), hiringSchema))
})
