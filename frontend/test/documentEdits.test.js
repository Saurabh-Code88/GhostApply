import {test} from 'node:test'
import assert from 'node:assert/strict'
import {documentPatch} from '../src/documentEdits.js'
test('Saving one package preserves edits made in multiple document tabs',()=>{
 const current=Object.freeze({revision:3,drafts:Object.freeze({tailoredResume:'Original',coverLetter:'Original letter',outreachEmail:'Original email'})})
 const edits=Object.freeze({...current.drafts,tailoredResume:'User resume edits',coverLetter:'User letter edits'})
 assert.deepEqual(documentPatch(current,edits),{revision:3,drafts:{tailoredResume:'User resume edits',coverLetter:'User letter edits'}})
 assert.equal(current.drafts.tailoredResume,'Original')
})
test('Reviewing an unchanged package omits empty drafts rejected by the API',()=>{
 const current={revision:4,drafts:{tailoredResume:'Preserved'}}
 assert.deepEqual(documentPatch(current,current.drafts,'reviewed'),{revision:4,reviewStatus:'reviewed'})
 assert.deepEqual(documentPatch(current,{tailoredResume:'Changed'},'reviewed'),{revision:4,drafts:{tailoredResume:'Changed'},reviewStatus:'reviewed'})
})
