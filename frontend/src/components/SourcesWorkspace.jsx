import {useState} from 'react'
import CompanyWatchlist from './CompanyWatchlist.jsx'
import FetchSummary,{FetchButton} from './FetchSummary.jsx'
import {PageHeading,Icon} from './ui.jsx'
export default function SourcesWorkspace({token,onUnauthorized,onComplete,fetcher,onNavigate}){
 const [,setSources]=useState([])
 return <><PageHeading eyebrow="SEARCH OPERATIONS" title="Your discovery sources." description="Manage company watchlists, public ATS boards and career imports here. Your job feed stays focused on opportunities." actions={<button className="button primary" onClick={()=>onNavigate('jobs')}><Icon name="search" size={16}/>Query-driven discovery</button>}/><CompanyWatchlist token={token} onUnauthorized={onUnauthorized} onComplete={onComplete} onSources={setSources}/><details className="evidence-panel"><summary>Legacy Greenhouse fetch</summary><p className="caption">Preserved for existing configurations. Use query-driven discovery for broader source coverage.</p><FetchButton fetcher={fetcher}/><FetchSummary fetcher={fetcher}/></details></>
}
