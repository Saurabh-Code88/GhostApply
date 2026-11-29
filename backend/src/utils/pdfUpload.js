import { open, unlink } from 'node:fs/promises'

export function pdfFileFilter(req, file, callback) {
  if (file.mimetype !== 'application/pdf') {
    const error = new Error('Only PDF resumes are allowed')
    error.status = 400
    return callback(error)
  }
  callback(null, true)
}

export function isPdfHeader(header) {
  return Buffer.isBuffer(header) && header.subarray(0, 5).equals(Buffer.from('%PDF-'))
}

export async function verifyPdfFile(filePath) {
  const handle = await open(filePath, 'r')
  try {
    const header = Buffer.alloc(5)
    await handle.read(header, 0, 5, 0)
    return isPdfHeader(header)
  } finally {
    await handle.close()
  }
}

export async function removeResumeUpload(filePath) {
  if (!filePath) return
  try {
    await unlink(filePath)
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Resume temporary-file cleanup failed')
  }
}
