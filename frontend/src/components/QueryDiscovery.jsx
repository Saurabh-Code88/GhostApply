import {useState} from 'react'
import {apiRequest,applicationUrl} from '../api.js'
import {Notice,Badge} from './ui.jsx'
export default function QueryDiscovery({token,onSaved,onError,enabled}){
 const [query,setQuery]=useState('Fresher software engineering jobs in India'),[result,setResult]=useState(null),[busy,setBusy]=useState(false)
 async function search(cursor=0){setBusy(true);try{const data=await apiRequest('/api/discovery/search',{token,method:'POST',body:{query,cursor}});setResult(data);await onSaved()}catch(e){onError(e)}finally{setBusy(false)}}
 return <section className="surface query-discovery" aria-label="Query-driven job discovery"><h3>Find early-career opportunities beyond your watchlist</h3><p>Search live public employer feeds in bounded batches. India eligibility, confirmed experience and saved preferences stay in force. Matching vacancies are saved to Discover Jobs and evaluated in My Matches.</p>
  <form onSubmit={e=>{e.preventDefault();search()}}><label>Discovery query<input value={query} maxLength={500} required onChange={e=>{setQuery(e.target.value);setResult(null)}} placeholder="Fresher backend or frontend jobs in India"/></label><button className="button primary" disabled={!enabled||busy||!query.trim()}>{busy?'Checking public sources…':'Discover and save matching jobs'}</button></form>
  {busy&&<p role="status">Checking up to six public feeds. This bounded batch can take up to two minutes. Nothing is applied for or sent.</p>}
  {result&&<><Notice title={`${result.inserted} new opportunities saved · ${result.opportunities.length} candidates in this batch`}>Checked {new Date(result.checkedAt).toLocaleString()}. Uncertain eligibility stays separate from compatible opportunities. Open My Matches to inspect the saved evidence.</Notice>
   <details><summary>Source coverage and limitations ({result.catalogSize} catalog sources)</summary>{result.sources.map(s=><p key={s.company}>{s.company}: {s.status} · {s.retrieved} vacancies read · {s.candidates} candidates{s.cached?' · cached within 15 minutes':''}{s.error?' · '+s.error:''}</p>)}{result.limitations.map(t=><p key={t}>{t}</p>)}</details>
   {result.opportunities.map(j=><article className="watchlist-source" key={j.applicationUrl}><strong>{j.company} — {j.title}</strong><p>{j.location} · {j.experience.minimumYears===null?'Experience minimum not stated':j.experience.minimumYears+' years minimum'}</p><Badge>{j.assessment==='compatible'?'Compatible with known requirements':'Promising — verify eligibility'}</Badge><p>Relevant saved skills: {j.skills.join(', ')||'Not established'}</p>{applicationUrl(j.applicationUrl)&&<a href={applicationUrl(j.applicationUrl)} target="_blank" rel="noopener noreferrer">Original application</a>}</article>)}
   {result.nextCursor!==null&&<button className="button secondary" disabled={busy} onClick={()=>search(result.nextCursor)}>Check next six sources</button>}
  </>}
 </section>
}
