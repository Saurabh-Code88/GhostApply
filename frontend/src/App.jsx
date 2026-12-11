import {UnsavedChangesProvider,useNavigationGuard} from './components/UnsavedChanges.jsx'
import {ThemeSwitcher} from './components/ThemeProvider.jsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest,clearSessionReads } from './api.js'
import AuthForm from './components/AuthForm.jsx'
import JobsWorkspace from './components/JobsWorkspace.jsx'
import AskWorkspace from './components/AskWorkspace.jsx'
import ProfileWorkspace from './components/ProfileWorkspace.jsx'
import SourcesWorkspace from './components/SourcesWorkspace.jsx'
import {ToastProvider} from './components/ProductControls.jsx'
import MatchesWorkspace from './components/MatchesWorkspace.jsx'
import PreparationWorkspace from './components/PreparationWorkspace.jsx'
import WorkflowWorkspace from './components/WorkflowWorkspace.jsx'
import AppShell from './components/AppShell.jsx'
import Overview from './components/Overview.jsx'
import {LoadingState} from './components/ui.jsx'
import {useFetchJobs,useResource} from './hooks.js'

function Workspace({session,onLogout}){
 const guard=useNavigationGuard(),activeView=useRef(null)
 const initial=()=>['overview','jobs','ask','resume','matches','research','applications','automation','tracker','sources'].includes(location.hash.slice(1))?location.hash.slice(1):'overview'
 const [view,changeView]=useState(initial),[revision,setRevision]=useState(0),[askSeed,setAskSeed]=useState(null),[preparationSeed,setPreparationSeed]=useState(null),[profileSection,setProfileSection]=useState('facts'),[matchCategory,setMatchCategory]=useState('compatible'),[visited,setVisited]=useState({}),[discoverySeed,setDiscoverySeed]=useState(null)
 const setView=useCallback((next,section)=>guard(()=>{activeView.current=next;if(next==='jobs')setDiscoverySeed(section?.keyword?{keyword:section.keyword}:null);if(next==='resume')setProfileSection(section||'facts');if(next==='matches')setMatchCategory(section||'compatible');changeView(next);location.hash=next;setVisited(v=>({...v,[next]:true}))}),[guard])
 activeView.current=view
 useEffect(()=>{const sync=()=>{const next=initial();if(next===activeView.current)return;guard(()=>{activeView.current=next;changeView(next);setVisited(v=>({...v,[next]:true}))},()=>history.replaceState(null,'','#'+activeView.current))};addEventListener('hashchange',sync);return()=>removeEventListener('hashchange',sync)},[guard])
 const refresh=useCallback(()=>setRevision(x=>x+1),[])
 const knowledge=useResource(view==='ask'?'/api/rag/status':null,session.token,onLogout,revision,view==='ask')
 const fetcher=useFetchJobs(session.token,onLogout,refresh)
 const props={token:session.token,onUnauthorized:onLogout,onNavigate:setView,owner:session.user.id,onPrepare:jobId=>{setPreparationSeed(jobId);setView('applications')}}
 return <ToastProvider><AppShell token={session.token} onUnauthorized={onLogout} view={view} onNavigate={setView} user={session.user} onLogout={onLogout}>
  {view==='overview'&&<Overview {...props} user={session.user}/>}
  {view==='jobs'&&<JobsWorkspace {...props} initial={discoverySeed} onComplete={refresh} revision={revision} onAsk={seed=>{setAskSeed(seed);setView('ask')}}/>}
  {view==='ask'&&<AskWorkspace {...props} knowledge={knowledge} initial={askSeed}/>}
  {view==='resume'&&<ProfileWorkspace {...props} initialTab={profileSection}/>}
  {view==='sources'&&<SourcesWorkspace {...props} fetcher={fetcher} onComplete={refresh}/>}
  {view==='matches'&&<MatchesWorkspace {...props} initialCategory={matchCategory} onResearch={id=>{setPreparationSeed(id);setView('research')}} onPrepare={id=>{setPreparationSeed(id);setView('applications')}}/>}
  {['research','applications'].map(mode=>(visited[mode]||view===mode)&&<section key={mode} hidden={view!==mode}><PreparationWorkspace {...props} mode={mode} initialJobId={view===mode?preparationSeed:null} active={view===mode}/></section>)}
  {['automation','tracker'].includes(view)&&<WorkflowWorkspace key={view} {...props} mode={view}/>}
 </AppShell></ToastProvider>
}

export default function App() {
  const [session, setSession] = useState(null), [loading, setLoading] = useState(true)
  const logout = useCallback(() => { clearSessionReads(); sessionStorage.removeItem('ga_v3_token');sessionStorage.removeItem('ga_active_hunt');sessionStorage.removeItem('ga_active_preparation'); setSession(null) }, [])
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
  if (!session) return <><div className="auth-theme"><ThemeSwitcher/></div><AuthForm onLogin={result => { sessionStorage.setItem('ga_v3_token', result.token); setSession(result) }} /></>
  return <UnsavedChangesProvider><Workspace key={session.user.id} session={session} onLogout={logout}/></UnsavedChangesProvider>
}
