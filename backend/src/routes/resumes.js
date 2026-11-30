import { mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { pdfFileFilter, verifyPdfFile, removeResumeUpload } from '../utils/pdfUpload.js'
import { HttpError, asyncRoute } from '../utils/httpError.js'

export function createResumesRouter({ prisma, resumes, profile, uploadDirectory }) {
  const router = express.Router()
  const storage = multer.diskStorage({
    destination: (req, file, done) => { mkdir(uploadDirectory, { recursive: true }).then(() => done(null, uploadDirectory), done) },
    filename: (req, file, done) => done(null, randomUUID())
  })
  const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: pdfFileFilter })
  router.get('/', asyncRoute(async (req, res) => {
    const resume = await prisma.resume.findFirst({ where: { userId: req.user.userId }, select: { id: true, createdAt: true, updatedAt: true } })
    res.json({ resume })
  }))
  router.post('/upload', (req, res, next) => {
    upload.single('resume')(req, res, async error => {
      try {
        if (error) throw error.code === 'LIMIT_FILE_SIZE' ? error : new HttpError(400, 'INVALID_UPLOAD', 'Upload one PDF in the resume field')
        if (!req.file || !await verifyPdfFile(req.file.path)) throw new HttpError(400, 'INVALID_UPLOAD', 'Upload a valid PDF resume')
        res.status(201).json(await resumes.process(req.file.path, req.user.userId))
      } catch (failure) { next(failure) }
      finally { await removeResumeUpload(req.file?.path) }
    })
  })
  router.post('/embed', asyncRoute(async (req, res) => res.json(await resumes.embed(req.user.userId))))
  router.post('/profile', asyncRoute(async (req, res) => {
    const resume = await resumes.owned(req.user.userId)
    res.json({ profile: await profile(resume.content) })
  }))
  return router
}
