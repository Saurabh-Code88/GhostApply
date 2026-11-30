import { createHash } from 'node:crypto'
import { HttpError } from '../utils/httpError.js'
export const textHash = text => createHash('sha256').update(text).digest('hex')
export function preprocessDocument(description) {
  if (typeof description !== 'string' || description.length > 2000000) throw new HttpError(422, 'INVALID_DOCUMENT', 'Document must contain supported plain text')
  const text = description.toWellFormed().normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .split('\n').map(line => line.replace(/[^\S\n]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) throw new HttpError(422, 'INVALID_DOCUMENT', 'Document contains no readable text')
  return text
}
const safeCut = (text, at) => at > 0 && /[\uDC00-\uDFFF]/.test(text[at] || '') && /[\uD800-\uDBFF]/.test(text[at-1]) ? at-1 : at
const heading = line => line.length <= 120 && (/^#{1,4}\s/.test(line) || /:$/.test(line) || /^(?:what you(?:'|\u2019)?ll do|responsibilities|required qualifications|preferred qualifications|requirements|qualifications|technical skills|skills|experience|education|benefits|about (?:you|the role|us)|employment|location restrictions)$/i.test(line))
export function chunkDocument(description, tokenizer, config) {
  const text = preprocessDocument(description), encode = (value, special = true) => tokenizer.encode(value, { add_special_tokens: special }).length
  const limit = Math.min(config.chunkTokens, config.contextTokens, tokenizer.model_max_length || config.contextTokens)
  if (limit < 8 || config.overlapTokens >= limit / 2) throw new HttpError(422, 'INVALID_TOKEN_LIMIT', 'Tokenizer context is incompatible with chunk configuration')
  const sections = []; let offset = 0
  for (const line of text.split('\n')) { if (heading(line)) sections.push({ offset, label: line.replace(/^#{1,4}\s*/, '').replace(/:$/, '') }); offset += line.length + 1 }
  const chunks = [], seen = new Set(); let start = 0
  while (start < text.length) {
    while (/\s/.test(text[start] || '') && start < text.length) start++
    if (start >= text.length) break
    let lo = start, hi = safeCut(text, Math.min(text.length, start + config.maxChunkChars))
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2), cut = safeCut(text, mid)
      if (encode(text.slice(start, cut)) <= limit) lo = mid
      else hi = mid - 1
    }
    let end = safeCut(text, lo)
    while (end > start && encode(text.slice(start, end)) > limit) end = safeCut(text, end - 1)
    if (end <= start) throw new HttpError(422, 'INVALID_TOKEN_LIMIT', 'A source segment cannot fit the tokenizer limit')
    if (end < text.length) {
      const window = text.slice(start, end), minimum = Math.floor(limit / 2)
      const breaks = [...window.matchAll(/\n\n|\n|[.!?]\s+|\s+/g)]
      // Prefer a paragraph, then line/sentence, then whitespace near the token window end.
      for (const type of [0, 1, 2]) {
        const candidate = breaks.filter(m => type === 0 ? m[0] === '\n\n' : type === 1 ? /\n|[.!?]/.test(m[0]) : true).at(-1)
        if (candidate) {
          const cut = start + candidate.index + candidate[0].length
          if (encode(text.slice(start, cut)) >= minimum) { end = cut; break }
        }
      }
    }
    const content = text.slice(start, end).trim(), tokenCount = encode(content), contentHash = textHash(content)
    if (tokenCount > limit) throw new HttpError(422, 'CHUNK_TOO_LONG', 'Chunk exceeds its validated token limit')
    if (content && !seen.has(contentHash)) {
      seen.add(contentHash)
      const section = sections.filter(section => section.offset <= start).at(-1)?.label || sections.find(section => section.offset >= start && section.offset < end)?.label || null
      chunks.push({ chunkIndex: chunks.length, sectionLabel: section, content, contentHash, tokenCount })
      if (chunks.length > 5000) throw new HttpError(422, 'DOCUMENT_TOO_LARGE', 'Document exceeds the supported chunk count')
    }
    if (end >= text.length) break
    let tail = end
    if (config.overlapTokens > 0) {
      let left = start + 1, right = end
      while (left < right) {
        const mid = Math.floor((left + right) / 2)
        if (encode(text.slice(safeCut(text, mid), end), false) <= config.overlapTokens) right = mid
        else left = mid + 1
      }
      tail = safeCut(text, left)
      // Prefer a word boundary, and never exceed the requested overlap.
      while (tail < end && !/\s/.test(text[tail - 1] || '')) tail++
      while (tail < end && encode(text.slice(tail, end), false) > config.overlapTokens) tail++
    }
    if (safeCut(text, tail) !== tail) tail++
    start = tail > start ? tail : end
  }
  if (!chunks.length) throw new HttpError(422, 'INVALID_DOCUMENT', 'No chunks could be generated')
  return chunks
}
