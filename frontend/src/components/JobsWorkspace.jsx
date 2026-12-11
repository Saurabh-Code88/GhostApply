import {useEffect,useState} from 'react'
import {apiRequest} from '../api.js'
import {useResource} from '../hooks.js'
import {uniqueJobs} from '../presentation.js'
import JobFilters from './JobFilters.jsx'
import JobCard from './JobCard.jsx'
import JobDetails from './JobDetails.jsx'
import QueryDiscovery from './QueryDiscovery.jsx'
import {OpportunityCard} from './Opportunity.jsx'
import JobDetailDrawer from './JobDetailDrawer.jsx'
import {ViewToggle,useJobLayout} from './ProductControls.jsx'
import {Drawer,useToast,WorkspaceTabs} from './ProductControls.jsx'
import {EmptyState,Icon,LoadingState,Notice,PageHeading} from './ui.jsx'
export default function JobsWorkspace({token,onUnauthorized,revision,onAsk,onComplete,onNavigate,onPrepare,initial,owner}){
 const [layout,setLayout]=useJobLayout()
 useEffect(()=>{if(initial?.keyword){setFilters({q:initial.keyword});setFeed('all');setPage(1)}},[initial])
 const [feed,setFeed]=useState(initial?.keyword?'all':'recommended'),[page,setPage]=useState(1),[filters,setFilters]=useState(initial?.keyword?{q:initial.keyword}:{}),[data,setData]=useState({jobs:[],total:0}),[loading,setLoading]=useState(false),[error,setError]=useState(null),[selected,setSelected]=useState(null),[match,setMatch]=useState(null),[refresh,setRefresh]=useState(0),[sort,setSort]=useState('suitability'),[busy,setBusy]=useState(false),[discoveryDates,setDiscoveryDates]=useState({}),[sortingDates,setSortingDates]=useState(false),toast=useToast()
 const compatible=useResource('/api/matches?category=compatible&page=1',token,onUnauthorized,refresh),sources=useResource('/api/sources',token,onUnauthorized)
 useEffect(()=>{if(feed==='recommended')return;const controller=new AbortController();setLoading(true);setError(null);const params=new URLSearchParams({page,limit:20,today:feed==='today',...filters})
 apiRequest('/api/jobs?'+params,{token,signal:controller.signal}).then(r=>setData({...r,jobs:uniqueJobs(r.jobs)})).catch(e=>{if(e.name!=='AbortError'){setError(e);if(e.status===401)onUnauthorized()}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[token,onUnauthorized,page,feed,filters,revision,refresh])
 useEffect(()=>{if(sort!=='date')return;const controller=new AbortController();let live=true;setSortingDates(true)
  async function dates(){try{const wanted=(compatible.data?.matches||[]).map(m=>m.jobId),found={};let total=0
   for(let page=1;page<=10;page++){const r=await apiRequest('/api/jobs?'+new URLSearchParams({page,limit:100,today:false}),{token,signal:controller.signal});total=r.total;for(const j of r.jobs)if(wanted.includes(j.id)&&j.createdAt)found[j.id]=j.createdAt;if(wanted.every(id=>found[id])||page*100>=total)break}
   if(live){setDiscoveryDates(found);if(wanted.some(id=>!found[id]))setError(new Error('Some discovery dates are unavailable. Opportunities without a loaded date appear last.'))}
  }catch(e){if(e.name!=='AbortError'&&live){setError(e);setSort('suitability');if(e.status===401)onUnauthorized()}}finally{if(live)setSortingDates(false)}}dates();return()=>{live=false;controller.abort()}
 },[sort,token,compatible.data,onUnauthorized])
 async function review(m,status){setBusy(true);try{await apiRequest('/api/matches/'+m.id,{token,method:'PATCH',body:{reviewStatus:status}});setMatch(s=>s?.id===m.id?{...s,reviewStatus:status}:s);setRefresh(v=>v+1);toast(status==='saved'?'Added to your shortlist':status==='dismissed'?'Opportunity dismissed':'Shortlist updated');return true}catch(e){setError(e);if(e.status===401)onUnauthorized();return false}finally{setBusy(false)}}
 async function prepare(m){if(await review(m,'saved'))onPrepare?.(m.jobId)}
 function apply(values){setFilters(values);setFeed('all');setPage(1)}
 const rows=(compatible.data?.matches||[]).filter(m=>m.reviewStatus!=='dismissed')
 if(sort==='date')rows.sort((a,b)=>new Date(discoveryDates[b.jobId]||0)-new Date(discoveryDates[a.jobId]||0))
 return <><PageHeading eyebrow="DISCOVER YOUR NEXT ROLE" title="Good opportunities. Within reach." description="Search public employer sources, then explore jobs grounded in your actual profile." actions={<button className="button secondary" onClick={()=>onNavigate('sources')}><Icon name="layers" size={16}/>Manage sources</button>}/>
 <QueryDiscovery token={token} owner={owner} enabled onError={e=>{setError(e);if(e.status===401)onUnauthorized()}} onSaved={()=>{setRefresh(v=>v+1);onComplete?.()}} onNavigate={onNavigate}/>
 {error&&<Notice tone="error" title="Discovery needs attention">{error.message}</Notice>}
 <WorkspaceTabs label="Discovery feed" choices={[['recommended','Recommended'],['all','All discoveries'],['today','Discovered today']]} value={feed} onChange={key=>{setFeed(key);setPage(1)}}/>
 <JobFilters filters={filters} onApply={apply} sources={sources.data?.sources||[]}/>
 <div className="feed-toolbar"><ViewToggle value={layout} onChange={setLayout}/><p>{feed==='recommended'?<><strong>{compatible.data?.total??'…'}</strong> compatible opportunities</>:<><strong>{data.total}</strong> saved discoveries</>}<span className="caption"> · {feed==='today'?'First discovered today, IST':'Original employer listings'}</span></p>{feed==='recommended'?<label className="sort-control">Sort<select aria-label="Sort recommendations" value={sort} onChange={e=>setSort(e.target.value)}><option value="suitability">Suitability</option><option value="date">Discovery date</option></select></label>:<span className="caption">Sorted by discovery date · not publication date</span>}</div>
 {sortingDates&&feed==='recommended'&&<p className="caption" role="status">Reading original discovery dates...</p>}
 {feed==='recommended'?compatible.loading?<LoadingState label="Loading relevant jobs"/>:rows.length?<div className={'premium-job-feed '+layout}>{rows.map(m=><OpportunityCard key={m.id} match={m} onOpen={setMatch} onSave={review} onDismiss={m=>review(m,'dismissed')} onPrepare={m=>prepare(m)} busy={busy}/>)}</div>:<EmptyState title="Start with a live discovery">Use the search above to find current openings, then rematch saved jobs in For You.</EmptyState>:loading?<LoadingState label="Loading discoveries" rows={4}/>:data.jobs.length?<div className={'premium-job-feed '+layout}>{data.jobs.map(j=><JobCard key={j.id} job={j} selected={selected?.id===j.id} onSelect={()=>setSelected(j)}/>)}</div>:<EmptyState title="No jobs match these filters" action={<button className="button secondary" onClick={()=>{setFilters({});setFeed('all')}}>Clear filters</button>}>Try another role or location. Requirements have not been silently relaxed.</EmptyState>}
 {feed!=='recommended'&&data.total>20&&<div className="pagination"><button className="button secondary" disabled={page===1||loading} onClick={()=>setPage(v=>v-1)}>Previous</button><span>Page {page} of {Math.ceil(data.total/20)}</span><button className="button secondary" disabled={page*20>=data.total||loading} onClick={()=>setPage(v=>v+1)}>Next</button></div>}
 <div className="discovery-footnote"><Icon name="info" size={15}/><p>Broader discovery can include experienced or uncertain roles. For You keeps mandatory conflicts and unverified opportunities separate. Discovery dates are not publication dates.</p><button className="text-button" onClick={()=>onNavigate('matches')}>Review assessments<Icon name="arrow" size={14}/></button></div>
 {selected&&<JobDetailDrawer token={token} job={selected} onClose={()=>setSelected(null)} onAsk={onAsk}/>}
 {match&&<JobDetailDrawer token={token} match={match} onClose={()=>setMatch(null)} onSave={review} onDismiss={m=>review(m,'dismissed')} onPrepare={prepare} busy={busy}/>}
 </>
}
