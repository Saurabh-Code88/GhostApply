import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from './api.js'
import AuthForm from './components/AuthForm.jsx'
import JobsWorkspace from './components/JobsWorkspace.jsx'
import AskWorkspace from './components/AskWorkspace.jsx'
import ResumeWorkspace from './components/ResumeWorkspace.jsx'
import MatchesWorkspace from './components/MatchesWorkspace.jsx'
import PreparationWorkspace from './components/PreparationWorkspace.jsx'
import WorkflowWorkspace from './components/WorkflowWorkspace.jsx'
import './styles/workflow.css'
import './styles/preparation.css'
import './styles/matches.css'
import AppShell from './components/AppShell.jsx'
import Overview from './components/Overview.jsx'
import {LoadingState} from './components/ui.jsx'
import {useFetchJobs,useResource} from './hooks.js'

function Workspace({session,onLogout}){
 const [view,setView]=useState('overview'),[revision,setRevision]=useState(0),[askSeed,setAskSeed]=useState(null)
 const [preparationSeed,setPreparationSeed]=useState(null)
 const refresh=useCallback(()=>setRevision(x=>x+1),[])
 const stats=useResource('/api/jobs/stats',session.token,onLogout,revision),knowledge=useResource('/api/rag/status',session.token,onLogout,revision,view!=='resume')
 const fetcher=useFetchJobs(session.token,onLogout,refresh)
 return <AppShell view={view} onNavigate={setView} user={session.user} onLogout={onLogout}>
  {view==='overview'&&<Overview stats={stats} knowledge={knowledge} fetcher={fetcher} onNavigate={setView} onRefresh={refresh}/>}
  {view==='jobs'&&<JobsWorkspace onComplete={refresh} token={session.token} onUnauthorized={onLogout} revision={revision} fetcher={fetcher} knowledge={knowledge} onAsk={seed=>{setAskSeed(seed);setView('ask')}}/>}
  {view==='ask'&&<AskWorkspace token={session.token} onUnauthorized={onLogout} knowledge={knowledge} initial={askSeed}/>}
  {view==='resume'&&<ResumeWorkspace token={session.token} onUnauthorized={onLogout}/>}
  {view==='matches'&&<MatchesWorkspace token={session.token} onUnauthorized={onLogout} onResearch={id=>{setPreparationSeed(id);setView('research')}} onPrepare={id=>{setPreparationSeed(id);setView('applications')}}/>}
  {['research','applications'].includes(view)&&<PreparationWorkspace key={view} token={session.token} onUnauthorized={onLogout} mode={view} initialJobId={preparationSeed}/>}
  {['automation','tracker'].includes(view)&&<WorkflowWorkspace key={view} token={session.token} onUnauthorized={onLogout} mode={view} onNavigate={setView}/>}
 </AppShell>
}

export default function App() {
  const [session, setSession] = useState(null), [loading, setLoading] = useState(true)
  const logout = useCallback(() => { sessionStorage.removeItem('ga_v3_token');sessionStorage.removeItem('ga_active_hunt');sessionStorage.removeItem('ga_active_preparation'); setSession(null) }, [])
  useEffect(() => {
    // v2 localStorage tokens are not read or reused; v3 requires issuer/audience-bound tokens.
    const token = sessionStorage.getItem('ga_v3_token'), controller = new AbortController()
    if (!token) { setLoading(false); return () => controller.abort() }
    apiRequest('/auth/me', { token, signal: controller.signal }).then(data => setSession({ token, user: data.user })).catch(error => {
      if (error.name !== 'AbortError') logout()
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [logout])
  if (loading) return <main className="boot-screen"><LoadingState label="Restoring your session"/></main>
  if (!session) return <AuthForm onLogin={result => { sessionStorage.setItem('ga_v3_token', result.token); setSession(result) }} />
  return <Workspace key={session.user.id} session={session} onLogout={logout}/>
}
