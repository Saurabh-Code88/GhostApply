import {Badge,CompanyMark,Icon} from './ui.jsx'
import {human} from '../presentation.js'
export default function JobCard({job,selected,onSelect}){
 return <button className={'job-card '+(selected?'is-selected':'')} aria-pressed={selected} onClick={onSelect}><div className="job-card-top"><CompanyMark company={job.company}/><span className="job-company">{job.company}</span><Icon name="chevron" size={15}/></div><span className="job-card-title">{job.title}</span><span className="job-location"><Icon name="pin" size={13}/>{job.location||'Location not provided'}</span><span className="job-tags"><Badge>{job.experienceLevel==='unknown'?'Experience not established':human(job.experienceLevel)}</Badge>{job.employmentType&&job.employmentType!=='unknown'&&job.employmentType!==job.experienceLevel&&<Badge>{human(job.employmentType)}</Badge>}{job.locationEligibility==='unknown'&&<span className="uncertain-label">Location eligibility unconfirmed</span>}</span></button>
}
