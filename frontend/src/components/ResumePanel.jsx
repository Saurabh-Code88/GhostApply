import { useEffect, useState } from 'react'
import { apiRequest } from '../api.js'
export default function ResumePanel({ token, onUnauthorized }) {
  const [resume, setResume] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    apiRequest('/api/resumes', { token, signal: controller.signal }).then(data => setResume(data.resume)).catch(error => {
      if (error.name !== 'AbortError') { setMessage(error.message); if (error.status === 401) onUnauthorized() }
    })
    return () => controller.abort()
  }, [token, onUnauthorized])
  async function upload(event) {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      const result = await apiRequest('/api/resumes/upload', { token, method: 'POST', body: new FormData(event.currentTarget) })
      setResume({ id: result.resumeId }); setMessage('Resume text saved. Embeddings have not been generated.')
    } catch (error) { setMessage(error.message); if (error.status === 401) onUnauthorized() }
    finally { setBusy(false) }
  }
  async function embed() {
    setBusy(true); setMessage('')
    try { await apiRequest('/api/resumes/embed', { token, method: 'POST' }); setMessage('Resume embedding saved (384 dimensions).') }
    catch (error) { setMessage(error.message); if (error.status === 401) onUnauthorized() }
    finally { setBusy(false) }
  }
  return <section className="card"><h2>Resume (optional)</h2>
    <p>Uploading extracts and stores PDF text locally. Embedding generation is explicit and may download model files on first use. A resume is not required to browse jobs.</p>
    <form onSubmit={upload}><label>PDF resume, up to 5 MB<input name="resume" type="file" accept="application/pdf" required /></label><button disabled={busy}>Save resume text</button></form>
    <button className="secondary" disabled={busy || !resume} onClick={embed}>Generate local embedding</button>
    {message && <p role="status">{message}</p>}
  </section>
}
