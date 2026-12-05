import CompanyWatchlist from './CompanyWatchlist.jsx'
import {useEffect,useRef,useState} from 'react'
import {apiRequest} from '../api.js'
import {uniqueJobs} from '../presentation.js'
import JobFilters from './JobFilters.jsx'
import JobCard from './JobCard.jsx'
import JobDetails from './JobDetails.jsx'
import FetchSummary,{FetchButton} from './FetchSummary.jsx'
import KnowledgeBaseStatus from './KnowledgeBaseStatus.jsx'
import {EmptyState,Icon,LoadingState,Notice,PageHeading} from './ui.jsx'
export default function JobsWorkspace({token,onUnauthorized,revision,fetcher,onAsk,knowledge,onComplete}){
 const [sources,setSources]=useState([])
 const [today,setToday]=useState(true),[page,setPage]=useState(1),[filters,setFilters]=useState({}),[data,setData]=useState({jobs:[],total:0})
 const [loading,setLoading]=useState(true),[error,setError]=useState(null),[selectedId,setSelectedId]=useState(null),[mobileDetails,setMobileDetails]=useState(false),[refresh,setRefresh]=useState(0)
 const detailTitle=useRef(null),lastSelected=useRef(null)
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError(null)
  const params=new URLSearchParams({page,limit:20,today,...filters})
  apiRequest('/api/jobs?'+params,{token,signal:controller.signal}).then(result=>{if(controller.signal.aborted)return;setData({...result,jobs:uniqueJobs(result.jobs)});setSelectedId(id=>result.jobs.some(j=>j.id===id)?id:result.jobs[0]?.id||null)})
   .catch(failure=>{if(failure.name!=='AbortError'){setData({jobs:[],total:0});setError(failure);if(failure.status===401)onUnauthorized()}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[token,onUnauthorized,page,today,filters,revision,refresh])
 const selected=!loading&&data.jobs.find(j=>j.id===selectedId)
 function closeDetails(){setMobileDetails(false);requestAnimationFrame(()=>lastSelected.current?.focus())}
 function apply(values){setFilters(values);setPage(1);setMobileDetails(false)}
 return <><PageHeading eyebrow="DISCOVERY" title="Find your next opportunity." description="Public company openings, organized around what matters to you." actions={<><button className="button secondary" aria-label="Refresh job list" disabled={loading} onClick={()=>setRefresh(x=>x+1)}><Icon name="refresh" size={16}/>Refresh</button><FetchButton fetcher={fetcher}/></>}/><FetchSummary fetcher={fetcher}/>{knowledge&&<KnowledgeBaseStatus resource={knowledge} compact/>}
  <div className="discovery-tabs"><div className="segmented" aria-label="Discovery date range"><button aria-pressed={today} onClick={()=>{setToday(true);setPage(1);setMobileDetails(false)}}>Fetched Today</button><button aria-pressed={!today} onClick={()=>{setToday(false);setPage(1);setMobileDetails(false)}}>All Jobs</button></div><span className="caption"><Icon name="clock" size={13}/>{today?'First discovered today · IST':'All saved discoveries'} · Not a publication date</span></div>
  <CompanyWatchlist token={token} onUnauthorized={onUnauthorized} onComplete={onComplete} onSources={setSources}/><JobFilters filters={filters} onApply={apply} sources={sources}/>
  {error&&<Notice tone="error" title="Jobs could not be loaded">{error.message}</Notice>}
  <div className={'jobs-workspace '+(mobileDetails?'show-details':'')} onKeyDown={e=>{if(e.key==='Escape'&&mobileDetails)closeDetails()}}>
   <section className="job-list-pane" aria-label="Job results"><div className="result-count"><h2>{loading?'Finding jobs…':`${data.total.toLocaleString()} ${data.total===1?'opportunity':'opportunities'}`}</h2><span>All supported providers</span></div>{loading?<LoadingState label="Loading job results" rows={4}/>:data.jobs.length===0?<EmptyState action={<div className="composer-actions"><button className="button secondary" onClick={()=>{setToday(false);setFilters({});setPage(1)}}>View All Jobs</button><FetchButton fetcher={fetcher}/></div>} title={today?'No discoveries for today yet':'No jobs match these filters'}>{today?'Run discovery or switch to All Jobs to explore saved openings. Today means first fetched in IST, not newly posted.':'Try a different search or clear your filters. Requirements have not been silently relaxed.'}</EmptyState>:<ul className="job-list">{data.jobs.map(job=><li key={job.id}><JobCard job={job} selected={job.id===selectedId} onSelect={event=>{lastSelected.current=event.currentTarget;setSelectedId(job.id);setMobileDetails(true);requestAnimationFrame(()=>detailTitle.current?.focus())}}/></li>)}</ul>}<div className="pagination"><button className="icon-button" aria-label="Previous page" disabled={page===1||loading} onClick={()=>{setPage(x=>x-1);setMobileDetails(false)}}><Icon name="chevron" className="reverse" size={16}/></button><span>Page {page}{data.total>0?' of '+Math.ceil(data.total/20):''}</span><button className="icon-button" aria-label="Next page" disabled={loading||page*20>=data.total} onClick={()=>{setPage(x=>x+1);setMobileDetails(false)}}><Icon name="chevron" size={16}/></button></div></section>
   <div className="job-detail-pane">{selected?<JobDetails ref={detailTitle} job={selected} onBack={closeDetails} onAsk={onAsk}/>:loading?<LoadingState label="Loading job details" rows={4}/>:<EmptyState icon="jobs" title="A closer look starts here">Select an opportunity to explore the role, original description and application link.</EmptyState>}</div>
  </div>
 </>
}
