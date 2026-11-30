import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from './api.js'
import AuthForm from './components/AuthForm.jsx'
import JobsPanel from './components/JobsPanel.jsx'
import AskPanel from './components/AskPanel.jsx'
import ResumePanel from './components/ResumePanel.jsx'

export default function App() {
  const [askOpen,setAskOpen]=useState(false)
  const [session, setSession] = useState(null), [loading, setLoading] = useState(true), [resumeOpen, setResumeOpen] = useState(false)
  const logout = useCallback(() => { sessionStorage.removeItem('ga_v3_token'); setSession(null); setResumeOpen(false); setAskOpen(false) }, [])
  useEffect(() => {
    // v2 localStorage tokens are not read or reused; v3 requires issuer/audience-bound tokens.
    const token = sessionStorage.getItem('ga_v3_token'), controller = new AbortController()
    if (!token) { setLoading(false); return () => controller.abort() }
    apiRequest('/auth/me', { token, signal: controller.signal }).then(data => setSession({ token, user: data.user })).catch(error => {
      if (error.name !== 'AbortError') logout()
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [logout])
  if (loading) return <main><p role="status">Loading...</p></main>
  if (!session) return <AuthForm onLogin={result => { sessionStorage.setItem('ga_v3_token', result.token); setSession(result) }} />
  return <main key={session.user.id}>
    <header><h1>GhostApply</h1><span>{session.user.name || session.user.email}</span>
      <button className="secondary" onClick={()=>setAskOpen(value=>!value)}>{askOpen?'Jobs dashboard':'Search / Ask AI'}</button>
      <button className="secondary" onClick={() => setResumeOpen(value => !value)}>{resumeOpen ? 'Close resume' : 'Optional resume'}</button>
      <button className="secondary" onClick={logout}>Sign out</button></header>
    {resumeOpen && <ResumePanel token={session.token} onUnauthorized={logout} />}
    {askOpen?<AskPanel token={session.token} onUnauthorized={logout} />:<JobsPanel token={session.token} onUnauthorized={logout} />}
  </main>
}
