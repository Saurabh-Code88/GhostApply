export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)
  const status = error instanceof HttpError ? error.status :
    (error.code === 'LIMIT_FILE_SIZE' || error.type === 'entity.too.large') ? 413 : error.type==='encoding.unsupported'?415:error instanceof SyntaxError && error.status === 400 ? 400 : 500
  const code = error instanceof HttpError ? error.code : status===415?'UNSUPPORTED_ENCODING':status === 413 ? 'UPLOAD_TOO_LARGE' : status === 400 ? 'INVALID_JSON' : 'INTERNAL_ERROR'
  const message = error instanceof HttpError ? error.message : status===415?'Compressed request bodies are not supported':status === 413 ? 'Request exceeds the supported size' : status === 400 ? 'Invalid JSON request' : 'Request could not be completed'
  res.status(status).json({ error: { code, message }, ...(error instanceof HttpError && error.summary ? { summary: error.summary } : {}) })
}
