import {FilterSelect} from './JobFilters.jsx'
export default function DiscoveryFilters({values,onChange,sources=[]}){return <>
 <FilterSelect label="Provider" name="provider" values={['greenhouse','lever','ashby','smartrecruiters','custom']} value={values.provider} onChange={onChange}/>
 <label>Company source<select aria-label="Company source" value={values.companySourceId||''} onChange={e=>onChange('companySourceId',e.target.value)}><option value="">Any company source</option>{sources.map(s=><option key={s.id} value={s.id}>{s.label||s.boardtoken} · {s.provider}/{s.region}{s.removedat?' (removed)':''}</option>)}</select></label>
 <FilterSelect label="Workplace" name="workplaceType" values={['remote','hybrid','onsite','unknown']} value={values.workplaceType} onChange={onChange}/>
 </>}
