import {applicationUrl} from '../api.js'
import {Icon} from './ui.jsx'
export function SourceLink({id,sources}){
 const index=sources.findIndex(s=>s.sourceId===id)
 if(index<0)return null
 return <a className="source-link" href={'#source-'+id} onClick={()=>{const target=document.getElementById('source-'+id);if(target){target.open=true;requestAnimationFrame(()=>{target.focus();target.scrollIntoView({block:'center'})})}}} aria-label={'Read supporting source '+(index+1)}>Source {index+1}<Icon name="arrow" size={11}/></a>
}
export default function SourcePanel({job,sources}){
 const passages=[...new Map([...(job.evidence||[]),...(job.eligibilityEvidence||[])].map(c=>[c.chunkId,c])).values()]
 return <div className="source-panel"><h4>Supporting sources  /  {job.provider||'greenhouse'}{job.region==='eu'?' / EU':''}</h4>{passages.map(chunk=>{const index=sources.findIndex(s=>s.sourceId===chunk.sourceId);return <details className="source-passage" id={'source-'+chunk.sourceId} key={chunk.chunkId} tabIndex={-1}><summary>Source {index>=0?index+1:'passage'}<span>{chunk.sectionLabel||'Original job passage'}</span></summary><p className="description">{chunk.text}</p></details>})}{applicationUrl(job.applicationUrl)&&<a className="application-link" href={applicationUrl(job.applicationUrl)} target="_blank" rel="noopener noreferrer">Original job application<Icon name="external" size={14}/></a>}{applicationUrl(job.hostedUrl)&&job.hostedUrl!==job.applicationUrl&&<a className="application-link" href={applicationUrl(job.hostedUrl)} target="_blank" rel="noopener noreferrer">Original hosted listing</a>}<p className="caption">References point to the stored employer document, not independent confirmation that the vacancy is still open.</p></div>
}
