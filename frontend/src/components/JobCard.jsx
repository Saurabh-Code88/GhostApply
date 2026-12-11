import {Badge,CompanyMark,Icon} from './ui.jsx'
import {applicationUrl} from '../api.js'
import {human,dateTime} from '../presentation.js'
export function experienceLabel(m){
 const x=m?.explanation?.experience
 if(!x)return null
 if(x.minimumYears!=null)return x.maximumYears!=null&&x.maximumYears!==x.minimumYears?x.minimumYears+'–'+x.maximumYears+' years':x.minimumYears+' years minimum'
 return x.entryRouteConfirmed?'Freshers welcome':'Experience not specified'
}
export const eligibilityLabel=m=>m?.eligibility==='compatible'?'Compatible':m?.eligibility==='confirmed_conflict'?'Not suitable':m?'Needs verification':'Not assessed'
export function fitSummary(m){
 const e=m?.explanation
 if(!e)return 'Open the employer’s description to review the requirements.'
 if(m.eligibility==='compatible')return e.matchingSkills?.length?e.experience?.minimumYears===0?'The stated experience range includes freshers. No known mandatory conflict.':'Your saved skills align with this role; no known mandatory conflict.':'No known mandatory conflict in your current assessment.'
 return e.conflicts?.[0]?.reason||e.unknowns?.[0]?.reason||e.manualReview?.summary||'Review the unresolved requirements before applying.'
}
export default function JobCard({job,match,selected,onSelect,onOpen,onSave,onDismiss,onPrepare,busy=false,compact=false}){
 const m=match,j=job||m||{},e=m?.explanation||{},name=j.company||m?.company,title=j.title||m?.title
 const url=applicationUrl(j.applicationUrl||m?.applicationUrl||(j.source==='greenhouse'?j.url:null)),skills=e.matchingSkills||[],tone=m?.eligibility==='compatible'?'success':m?.eligibility==='confirmed_conflict'?'error':m?'warning':''
 const experience=experienceLabel(m)||(j.experienceLevel&&j.experienceLevel!=='unknown'?human(j.experienceLevel):'Experience not specified')
 return <article className={'premium-job-card '+(compact?'compact ':'')+(selected?'selected':'')}>
 <div className="premium-job-top"><CompanyMark company={name}/><div><span className="company-name">{name}</span><button type="button" className="opportunity-title" aria-label={'View opportunity: '+title+' at '+name} onClick={event=>onOpen?onOpen(m||j):onSelect?.(event)}>{title}</button></div>{onSave&&m&&<button className={'icon-button bookmark '+(m.reviewStatus==='saved'?'saved':'')} disabled={busy} aria-label={(m.reviewStatus==='saved'?'Unsave ':'Save ')+title} aria-pressed={m.reviewStatus==='saved'} onClick={()=>onSave(m,m.reviewStatus==='saved'?'new':'saved')}><Icon name="bookmark" size={18}/></button>}</div>
 <div className="premium-job-meta"><span><Icon name="pin" size={14}/>{j.location||m?.location||'Location not provided'}</span><span><Icon name="clock" size={14}/>{experience}</span>{j.employmentType&&j.employmentType!=='unknown'&&<span>{human(j.employmentType)}</span>}</div>
 <div className="premium-job-status"><Badge tone={tone}><Icon name={tone==='success'?'check':'info'} size={13}/>{eligibilityLabel(m)}</Badge>{e.career?.level&&e.career.level!=='unknown'&&<span>{human(e.career.level)}</span>}{skills.length>0&&<div className="skill-chips">{skills.slice(0,compact?3:5).map(v=><span key={v}>{v}</span>)}</div>}</div>
 {!compact&&<p className="premium-job-summary">{fitSummary(m)}</p>}
 {j.postedAt?<p className="job-card-date">Posted {dateTime(j.postedAt)}</p>:j.createdAt?<p className="job-card-date">Discovered {dateTime(j.createdAt)} · publication date not supplied</p>:null}
 <div className="premium-job-bottom"><button className="text-button" onClick={()=>onOpen?onOpen(m||j):onSelect?.()}>View details<Icon name="arrow" size={14}/></button><div className="job-card-links">{onDismiss&&m&&<button className="text-button muted" aria-label={'Dismiss '+title} disabled={busy} onClick={()=>onDismiss(m)}><Icon name="close" size={14}/><span>Dismiss</span></button>}{onPrepare&&m&&<button className="button secondary" disabled={busy} onClick={()=>onPrepare(m)}>Prepare</button>}{url&&<a href={url} className="text-button" target="_blank" rel="noopener noreferrer" aria-label={'Apply to '+title+' at '+name}>Apply<Icon name="external" size={14}/></a>}</div></div>
 </article>
}
