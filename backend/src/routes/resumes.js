import { mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { pdfFileFilter, verifyPdfFile, removeResumeUpload } from '../utils/pdfUpload.js'
import { HttpError, asyncRoute } from '../utils/httpError.js'
import { skillsIn } from '../services/queryIntent.js'
import {ragWork} from '../services/hybridRag.js'

export function createResumesRouter({ prisma, resumes, profile, candidateProfiles, uploadDirectory,onCandidateChange=async()=>{} }) {
  const router = express.Router()
  const storage = multer.diskStorage({
    destination: (req, file, done) => { mkdir(uploadDirectory, { recursive: true }).then(() => done(null, uploadDirectory), done) },
    filename: (req, file, done) => done(null, randomUUID())
  })
  // Busboy emits partsLimit at the boundary after its last accepted part.
  // files/fields still enforce exactly one file and no text fields.
  const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2, fieldNameSize: 100, headerPairs: 32 }, fileFilter: pdfFileFilter })
  router.get('/', asyncRoute(async (req, res) => {
    const resume = await prisma.resume.findFirst({ where: { userId: req.user.userId }, select: { id: true, createdAt: true, updatedAt: true } })
    res.json({ resume })
  }))
  router.get('/candidate',asyncRoute(async(req,res)=>res.json({profile:await candidateProfiles.get(req.user.userId),confirmation:'All saved fields are explicitly user-confirmed; omitted fields remain unknown'})))
  router.post('/candidate',asyncRoute(async(req,res)=>{const saved=await candidateProfiles.save(req.user.userId,req.body);await onCandidateChange(req.user.userId);res.json({profile:saved})}))
  router.post('/candidate/suggest',asyncRoute(async(req,res)=>{
    const resume=await resumes.owned(req.user.userId)
    res.json({suggestions:{confirmedSkills:skillsIn(resume.content)},confirmed:false,notice:'Literal resume skill mentions only. Review and save to confirm; no candidate facts were saved.'})
  }))
  router.post('/upload', (req, res, next) => {
    upload.single('resume')(req, res, async error => {
      try {
        if (error) throw error.code === 'LIMIT_FILE_SIZE' ? error : new HttpError(400, 'INVALID_UPLOAD', 'Upload one PDF in the resume field')
        if (!req.file || !await verifyPdfFile(req.file.path)) throw new HttpError(400, 'INVALID_UPLOAD', 'Upload a valid PDF resume')
        const saved=await ragWork(()=>resumes.process(req.file.path, req.user.userId));await onCandidateChange(req.user.userId);res.status(201).json(saved)
      } catch (failure) { next(failure) }
      finally { await removeResumeUpload(req.file?.path) }
    })
  })
  router.post('/embed', asyncRoute(async (req, res) => res.json(await ragWork(()=>resumes.embed(req.user.userId)))))
  router.post('/profile', asyncRoute(async (req, res) => {
    const resume = await resumes.owned(req.user.userId)
    res.json({ profile: await ragWork(()=>profile(resume.content)) })
  }))
  return router
}
