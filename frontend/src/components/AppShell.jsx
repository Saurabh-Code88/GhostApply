import {useRef,useState} from 'react'
import {Brand,Icon} from './ui.jsx'
import {initials} from '../presentation.js'
const destinations=[['overview','grid','Overview'],['jobs','jobs','Discover Jobs'],['matches','jobs','Matches'],['research','search','Research'],['applications','file','Applications'],['tracker','jobs','Tracker'],['automation','clock','Daily review'],['ask','spark','Ask AI'],['resume','file','My Resume']]
export default function AppShell({view,onNavigate,user,onLogout,children}){
 const [collapsed,setCollapsed]=useState(false),drawer=useRef(null),main=useRef(null)
 function navigate(next){onNavigate(next);drawer.current?.close();requestAnimationFrame(()=>main.current?.focus())}
 function containDrawerFocus(event){
  if(event.key!=='Tab')return
  const controls=[...event.currentTarget.querySelectorAll('button:not(:disabled),a[href],summary,input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(element=>element.getClientRects().length&&(!element.closest('details:not([open])')||element.tagName==='SUMMARY'))
  const first=controls[0],last=controls.at(-1)
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
 }
 const nav=<nav aria-label="Workspace navigation">{destinations.map(([id,icon,label])=><button key={id} type="button" aria-label={label} aria-current={view===id?'page':undefined} className={'nav-item '+(view===id?'active':'')} onClick={()=>navigate(id)}><Icon name={icon}/><span className="nav-label">{label}</span>{id==='ask'&&<span className="nav-tag">AI</span>}</button>)}</nav>
 const account=<details className="account"><summary aria-label="Account menu"><span className="avatar">{initials(user.name||user.email)}</span><span className="account-name"><strong>{user.name||'Your account'}</strong><small>Personal workspace</small></span><Icon name="chevron" size={14}/></summary><div className="account-popover"><p>{user.email}</p><button type="button" className="text-button" onClick={onLogout}><Icon name="logout"/>Sign out</button></div></details>
 return <div className={'app-shell '+(collapsed?'is-collapsed':'')}>
  <a className="skip-link" href="#workspace">Skip to workspace</a>
  <aside className="sidebar"><div className="sidebar-brand"><Brand compact={collapsed}/><button className="icon-button collapse-button" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} onClick={()=>setCollapsed(x=>!x)}><Icon name="panel" size={16}/></button></div><p className="sidebar-label">WORKSPACE</p>{nav}<div className="sidebar-bottom"><div className="sidebar-note"><span className="status-dot"/>Public job discovery</div>{account}</div></aside>
  <dialog className="nav-drawer" ref={drawer} aria-label="Navigation" onKeyDown={containDrawerFocus}><div className="drawer-heading"><Brand/><button className="icon-button" aria-label="Close navigation" onClick={()=>drawer.current.close()}><Icon name="close"/></button></div>{nav}<div className="sidebar-bottom">{account}</div></dialog>
  <div className="app-main"><header className="topbar"><div className="topbar-location"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>drawer.current.showModal()}><Icon name="menu"/></button><span className="breadcrumb-parent">Workspace</span><span className="breadcrumb-divider">/</span><strong>{destinations.find(([id])=>id===view)?.[2]}</strong></div><div className="topbar-right"><span className="topbar-hint"><Icon name="jobs" size={14}/>Your next move, in focus</span><button className="avatar avatar-button" aria-label="Open My Resume" onClick={()=>navigate('resume')}>{initials(user.name||user.email)}</button></div></header><main id="workspace" ref={main} tabIndex={-1} className={'workspace workspace-'+view}>{children}</main><footer className="workspace-footer"><span>GhostApply · Discovery, grounded in evidence.</span><span>Always verify the original job requirements.</span></footer></div>
 </div>
}
