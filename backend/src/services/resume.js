import { readFile } from 'node:fs/promises'
import { embedSavedResume } from '../utils/resumeEmbedding.js'
import { HttpError } from '../utils/httpError.js'
import { requireUserId } from '../utils/tenant.js'

export function createResumeService({ prisma, pool, saveResumeEmbedding,
  parse = async bytes => { const { default: pdfParse } = await import('pdf-parse/lib/pdf-parse.js'); return pdfParse(bytes) },
  embed = async text => { const { generateEmbedding } = await import('../utils/embeddings.js'); return generateEmbedding(text) } }) {
  const owned = async userId => {
    requireUserId(userId)
    const resume = await prisma.resume.findFirst({ where: { userId } })
    if (!resume) throw new HttpError(404, 'RESUME_NOT_FOUND', 'Upload a resume first')
    return resume
  }
  return {
    async process(filePath, userId) {
      requireUserId(userId)
      let result
      try { result = await parse(await readFile(filePath)) }
      catch { throw new HttpError(422, 'INVALID_PDF', 'PDF could not be processed') }
      const content = result.text?.replace(/\s+/g, ' ').trim()
      if (!content || content.length > 200000) throw new HttpError(422, 'INVALID_PDF', 'PDF must contain readable text within the supported size')
      // Content replacement and vector invalidation share one row-locking transaction.
      const resume = await prisma.$transaction(async transaction => {
        const saved = await transaction.resume.upsert({ where: { userId }, create: { userId, content },
          update: { content, targetRoles: null, targetSkills: null, searchKeywords: null, experienceLevel: null } })
        await transaction.$executeRaw`UPDATE resumes SET embedding = NULL WHERE id = ${saved.id} AND userid = ${userId}`
        return saved
      })
      return { resumeId: resume.id, resumeSaved: true, embeddingReady: false, characters: content.length }
    },
    async embed(userId) {
      const resume = await owned(userId)
      const result = await embedSavedResume({ text: resume.content,
        clear: async () => {
          const result = await pool.query('UPDATE resumes SET embedding = NULL WHERE id = $1 AND userid = $2 AND updatedat = $3', [resume.id, userId, resume.updatedAt])
          if (result.rowCount !== 1) throw new Error('Resume changed during embedding')
        },
        generate: embed, save: async vector => {
          const result = await pool.query('UPDATE resumes SET embedding = $1::vector WHERE id = $2 AND userid = $3 AND updatedat = $4',
            [JSON.stringify(vector), resume.id, userId, resume.updatedAt])
          if (result.rowCount !== 1) throw new Error('Resume changed during embedding')
        } })
      if (!result.embeddingReady) throw new HttpError(503, 'EMBEDDING_UNAVAILABLE', result.embeddingError)
      return { resumeId: resume.id, embeddingReady: true }
    },
    owned
  }
}
