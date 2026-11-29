import test from 'node:test'
import assert from 'node:assert/strict'
import { pdfFileFilter, isPdfHeader } from '../src/utils/pdfUpload.js'

test('requires PDF MIME type', () => {
  pdfFileFilter({}, { mimetype: 'application/pdf' }, (error, allowed) => {
    assert.equal(error, null)
    assert.equal(allowed, true)
  })
  pdfFileFilter({}, { mimetype: 'text/plain' }, error => assert.equal(error.status, 400))
})
test('requires the PDF magic bytes, even when the MIME type claims PDF', () => {
  assert.equal(isPdfHeader(Buffer.from('%PDF-1.7')), true)
  for (const value of [Buffer.from('hello'), Buffer.from('%PDF'), Buffer.alloc(0), null]) {
    assert.equal(isPdfHeader(value), false)
  }
})
