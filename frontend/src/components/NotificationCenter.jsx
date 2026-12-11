import {useState} from 'react'
import {apiRequest} from '../api.js'
import {useResource} from '../hooks.js'
import {Drawer,useToast} from './ProductControls.jsx'
import {Icon,LoadingState,Notice,EmptyState,Badge} from './ui.jsx'
import {dateTime} from '../presentation.js'
const destinations=new Set(['overview','jobs','matches','resume','research','applications','tracker','automation','ask','sources'])
export default function NotificationCenter({token,onUnauthorized,onNavigate}){
 const [open,setOpen]=useState(false),[revision,setRevision]=useState(0),[unreadOnly,setUnreadOnly]=useState(false),[busy,setBusy]=useState(null),[error,setError]=useState(null),toast=useToast()
 const resource=useResource('/api/workflow/notifications',token,onUnauthorized,revision)
 const notifications=resource.data?.notifications||[],unread=notifications.filter(n=>!n.readat).length,visible=notifications.filter(n=>!unreadOnly||!n.readat)
 async function markRead(n){setBusy(n.id);try{await apiRequest('/api/workflow/notifications/'+n.id+'/read',{token,method:'PATCH',body:{}});setRevision(v=>v+1);toast('Notification marked as read')}catch(e){setError(e.message);if(e.status===401)onUnauthorized()}finally{setBusy(null)}}
 return <><button className="icon-button notification-toggle" aria-label={'Notifications'+(unread?', '+unread+' unread':'')} title="Notifications" onClick={()=>setOpen(true)}><Icon name="bell" size={19}/>{unread>0&&<span className="notification-count">{unread>99?'99+':unread}</span>}</button>
 {open&&<Drawer label="Notifications" onClose={()=>setOpen(false)}><div className="notification-heading"><div><h2>Your activity inbox</h2><p className="secondary-text">{resource.loading?'Checking for updates…':unread?unread+' unread updates':'You are up to date.'}</p></div><label className="match-checkbox"><input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)}/>Unread only</label></div>{(error||resource.error)&&<Notice tone="error" title="Updates could not load">{error||resource.error.message}</Notice>}{resource.loading?<LoadingState label="Loading notifications"/>:visible.length?<div className="notification-list">{visible.map(n=><article key={n.id} className={'notification-item '+(!n.readat?'unread':'')}><span className="notification-symbol"><Icon name={/match/i.test(n.kind||n.title)?'spark':'activity'}/></span><div><div className="section-heading"><h3>{n.title}</h3>{!n.readat&&<Badge tone="accent">New</Badge>}</div><time>{dateTime(n.createdat)}</time>{n.details?.date&&<p>Due {dateTime(n.details.date)}</p>}<div className="notification-actions"><button className="text-button" onClick={()=>{setOpen(false);onNavigate(destinations.has(n.target)?n.target:'automation')}}>Open workspace<Icon name="arrow" size={14}/></button>{!n.readat&&<button className="text-button muted" disabled={busy===n.id} onClick={()=>markRead(n)}>{busy===n.id?'Updating…':'Mark read'}</button>}</div></div></article>)}</div>:<EmptyState icon="bell" title={unreadOnly?'All caught up':'No notifications yet'}>Real updates from your searches, matching and application preparation will appear here.</EmptyState>}</Drawer>}
 </>
}

