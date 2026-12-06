import CareerImport from './CareerImport.jsx'
import QueryDiscovery from './QueryDiscovery.jsx'
import {useCallback,useEffect,useRef,useState} from 'react'
import {apiRequest} from '../api.js'
import {dateTime,human} from '../presentation.js'
import {Badge,Notice} from './ui.jsx'
import {activeHunt as active,nextHuntPoll} from '../huntProgress.js'
const advice={SOURCE_EXISTS:'This board is already in your watchlist. Restore its saved entry if removed.',RATE_LIMITED:'The provider is cooling down. Retry later.',HUNT_BUSY:'Another discovery run is active. Wait for it to finish.',UNSUPPORTED_SOURCE:'Use a direct Greenhouse, Lever or Ashby board URL.',SOURCE_CHANGED:'Source settings changed; start a new hunt for this source.',HUNT_ACTIVATION_GATED:'Multi-source discovery is disabled in this environment.'}
export default function CompanyWatchlist({token,onUnauthorized,onComplete,onSources}){
 const [sources,setSources]=useState([]),[selection,setSelection]=useState([]),[url,setUrl]=useState(''),[label,setLabel]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(null),[validation,setValidation]=useState(null),[enabled,setEnabled]=useState(false)
 const [detection,setDetection]=useState(null),[candidate,setCandidate]=useState(''),[confirmed,setConfirmed]=useState(false)
 const [runId,setRunId]=useState(()=>sessionStorage.getItem('ga_active_hunt')||''),[run,setRun]=useState(null),[resume,setResume]=useState(0)
 const completed=useRef(null),requestKey=useRef(null)
 const failure=useCallback(e=>{setError(e);if(e.status===401)onUnauthorized()},[onUnauthorized])
 const load=useCallback(async()=>{const data=await apiRequest('/api/sources',{token});setSources(data.sources);onSources(data.sources)},[token,onSources])
 useEffect(()=>{let live=true;apiRequest('/api/hunts/config',{token}).then(x=>{if(live)setEnabled(x.enabled)}).catch(failure);load().catch(failure);return()=>{live=false}},[token,load,failure])
 useEffect(()=>{
  if(!runId)return
  const controller=new AbortController();let timer,reads=0
  async function poll(){try{const {hunt}=await apiRequest('/api/hunts/'+encodeURIComponent(runId),{token,signal:controller.signal});if(controller.signal.aborted)return;setRun(hunt);reads++
   const delay=nextHuntPoll(hunt.status,reads)
   if(delay!==null)timer=setTimeout(poll,delay)
   else if(!active(hunt.status)&&completed.current!==hunt.id){completed.current=hunt.id;onComplete();load().catch(failure)}
   else if(active(hunt.status))setError(new Error('Progress polling paused. Refresh progress to reconnect to the saved run.'))
  }catch(e){if(e.name!=='AbortError'){if(e.status===404){sessionStorage.removeItem('ga_active_hunt');setRunId('');setRun(null)}failure(e)}}}
  poll();return()=>{controller.abort();clearTimeout(timer)}
 },[runId,token,onComplete,load,failure,resume])
 async function action(work){if(busy)return;setBusy(true);setError(null);try{await work()}catch(e){failure(e)}finally{setBusy(false)}}
 const mutate=(id,method,body)=>action(async()=>{await apiRequest('/api/sources/'+encodeURIComponent(id),{token,method,body});await load()})
 async function start(){await action(async()=>{requestKey.current??=crypto.randomUUID();const data=await apiRequest('/api/hunts',{token,method:'POST',body:{sourceIds:selection,requestKey:requestKey.current}});requestKey.current=null;sessionStorage.setItem('ga_active_hunt',data.id);setRun(null);setRunId(data.id);setResume(x=>x+1)})}
 const running=!!runId&&(!run||active(run.status))
 return <section className="watchlist-panel" aria-label="Company watchlist"><div className="section-heading"><h2>Company watchlist</h2><Badge>Greenhouse · Lever · Ashby · SmartRecruiters</Badge></div>
  <p>Add a public company career page or supported recruitment board. Detection is bounded; JavaScript-only, restricted and Workday pages may need manual use.</p>
  {!enabled&&<Notice title="Local discovery is disabled">Multi-source hunts require explicit isolated local configuration. Legacy Greenhouse discovery remains available.</Notice>}
  {error&&<Notice tone="error" title="Watchlist action needs attention">{advice[error.code]||error.message}</Notice>}
  <form className="watchlist-add" onSubmit={e=>{e.preventDefault();action(async()=>{const selected=detection?.candidates?.find(c=>c.source.key===candidate);if(!selected)return;await apiRequest('/api/sources',{token,method:'POST',body:{resolutionProof:selected.proof,confirmed,label:label.trim()||undefined}});setUrl('');setLabel('');setValidation(null);setDetection(null);setCandidate('');await load()})}}>
   <label>Career page or recruitment board URL<input type="url" required value={url} onChange={e=>{setUrl(e.target.value);setValidation(null);setDetection(null);setCandidate('')}} placeholder="https://jobs.lever.co/company" maxLength={500}/></label>
   <label>Company label<input value={label} onChange={e=>setLabel(e.target.value)} maxLength={200} placeholder="Your company label (required to save vacancies)"/></label>
   <button type="button" className="button secondary" disabled={busy||!url} onClick={()=>action(async()=>{const result=await apiRequest('/api/sources/resolve',{token,method:'POST',body:{url}});setDetection(result);setCandidate(result.candidates?.length===1?result.candidates[0].source.key:'');setConfirmed(false)})}>Detect source</button>
   <button className="button primary" disabled={busy||!candidate||(detection?.requiresConfirmation&&!confirmed)}>Add source</button>
  </form>
  {detection&&<Notice title={'Detection: '+detection.status}>{detection.message||'Confidence: '+detection.confidence}{!!detection.candidates?.length&&<><label>Resolved recruitment source<select value={candidate} onChange={e=>{setCandidate(e.target.value);setConfirmed(false)}}><option value="">Select a source</option>{detection.candidates.map(c=><option key={c.source.key} value={c.source.key}>{c.source.provider} / {c.source.region} / {c.source.token}</option>)}</select></label>{detection.requiresConfirmation&&<label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed and confirm this uncertain or ambiguous source</label>}<details><summary>Supporting detection evidence</summary>{detection.evidence.map((e,i)=><p key={i} className="caption">{e.method}: {e.url}</p>)}</details><p className="caption">Detection does not verify current vacancies. Validate the saved source before hunting.</p></>}</Notice>}
  <QueryDiscovery token={token} enabled={enabled} onSaved={async()=>{await load();onComplete?.()}} onError={failure}/>
  <CareerImport token={token} onSaved={load} onError={failure}/>
  <details><summary>Accepted board URL examples</summary><p>https://boards.greenhouse.io/company<br/>https://jobs.lever.co/company<br/>https://jobs.eu.lever.co/company<br/>https://jobs.ashbyhq.com/company</p><p>A board token or your label does not verify the employer's legal identity.</p></details>
  {validation&&<Notice title={'Validation: '+validation.status}>{validation.identity.provider} / {validation.identity.region} / {validation.identity.token} · {validation.counts.retrieved} retrieved{validation.error&&' · '+(advice[validation.error.code]||validation.error.message)}</Notice>}
  <div className="watchlist-sources">{sources.length===0?<p>No saved company sources yet.</p>:sources.map(s=><article className="watchlist-source" key={s.id}>
   <label className="source-select"><input type="checkbox" aria-label={'Select '+(s.label||s.boardtoken)} disabled={!s.enabled||!!s.removedat||running} checked={selection.includes(s.id)&&s.enabled&&!s.removedat} onChange={e=>{requestKey.current=null;setSelection(ids=>e.target.checked?[...ids,s.id]:ids.filter(id=>id!==s.id))}}/><strong>{s.label||s.boardtoken}</strong><Badge>{s.provider}{s.region==='eu'?' · EU':''}</Badge></label>
   <p className="caption">{s.canonicalkey} · {s.removedat?'Removed':s.enabled?'Enabled':'Disabled'} · Validation: {s.validationstatus}<br/>Last successful fetch: {dateTime(s.lastsuccessat)} · New jobs: {s.lastnewjobs}{s.failurecode&&' · '+(advice[s.failurecode]||human(s.failurecode))}</p>
   <label>Company label<input aria-label={'Company label for '+s.boardtoken} defaultValue={s.label||''} key={s.id+':'+s.revision} maxLength={200} onBlur={e=>{const value=e.target.value.trim()||null;if(value!==s.label)mutate(s.id,'PATCH',{label:value})}}/></label>
   <div className="composer-actions"><button className="button secondary" disabled={busy} onClick={()=>action(async()=>{setValidation(await apiRequest('/api/sources/validate',{token,method:'POST',body:{url:s.sourceurl?s.sourceurl:s.provider==='smartrecruiters'?`https://careers.smartrecruiters.com/${s.boardtoken}`:s.provider==='greenhouse'?`https://boards.greenhouse.io/${s.boardtoken}`:s.provider==='ashby'?`https://jobs.ashbyhq.com/${s.boardtoken}`:`https://jobs.${s.region==='eu'?'eu.':''}lever.co/${s.boardtoken}`,sourceId:s.id}}));await load()})}>Validate source</button>
   {s.removedat?<button className="button secondary" disabled={busy} onClick={()=>mutate(s.id,'PATCH',{restore:true,enabled:true})}>Restore source</button>:<><button className="button secondary" disabled={busy} onClick={()=>{setSelection(ids=>ids.filter(id=>id!==s.id));mutate(s.id,'PATCH',{enabled:!s.enabled})}}>{s.enabled?'Disable':'Enable'}</button><button className="text-button" disabled={busy} onClick={()=>{setSelection(ids=>ids.filter(id=>id!==s.id));mutate(s.id,'DELETE')}}>Remove source</button></>}</div>
  </article>)}</div>
  <div className="composer-actions"><button className="button secondary" disabled={running} onClick={()=>{requestKey.current=null;setSelection(sources.filter(s=>s.enabled&&!s.removedat).slice(0,8).map(s=>s.id))}}>Select enabled (up to 8)</button><button className="button secondary" disabled={running||!sources.length} onClick={()=>{requestKey.current=null;const available=sources.filter(s=>s.enabled&&!s.removedat),last=Math.max(-1,...selection.map(id=>available.findIndex(s=>s.id===id))),begin=(last+1)%Math.max(1,available.length);setSelection(available.slice(begin,begin+8).map(s=>s.id))}}>Select next batch (up to 8)</button><button className="button primary" disabled={!enabled||busy||running||!selection.length||selection.length>8} onClick={start}>Start hunt ({selection.length}/8)</button></div>
  {runId&&<section className="hunt-progress" aria-label="Hunt progress"><h3>Hunt: {run?human(run.status):'Loading progress'}</h3><p className="caption">Run ID: {runId}. Saved across page refreshes.</p><button className="text-button" onClick={()=>setResume(x=>x+1)}>Refresh progress</button>{running&&run&&<button className="button secondary" disabled={busy||run.status==='cancelling'} onClick={()=>action(async()=>{await apiRequest('/api/hunts/'+encodeURIComponent(runId)+'/cancel',{token,method:'POST'});setResume(x=>x+1)})}>Cancel hunt</button>}
   {run?.sources.map(f=><div className="source-progress" key={f.id}><strong>{sources.find(s=>s.id===f.sourceid)?.label||sources.find(s=>s.id===f.sourceid)?.boardtoken||f.sourceid}</strong> · {human(f.status)}<p>Retrieved {f.retrieved} · Inserted {f.progress.inserted||0} · Updated {f.progress.updated||0} · Unchanged {f.progress.duplicate||0} · Failed {f.invalid+(f.progress.url_collision||0)+(f.progress.identity_collision||0)}</p>{f.failurecode&&<p>{advice[f.failurecode]||human(f.failurecode)}</p>}</div>)}
   {run?.status==='partial'&&<Notice tone="warning" title="Partial success">Committed vacancies were preserved. Inspect failed sources and retry a new hunt when ready.</Notice>}
  </section>}
 </section>
}
