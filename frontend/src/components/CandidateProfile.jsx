import {useUnsavedChanges} from './UnsavedChanges.jsx'
import {useEffect,useState} from 'react'
import {apiRequest} from '../api.js'
import {useResource} from '../hooks.js'
import {Notice,Badge,LoadingState,Icon} from './ui.jsx'
import {TagInput,AvailabilityWarning,useToast} from './ProductControls.jsx'
const fields=[['graduationYear','Graduation year','number'],['degree','Degree','text'],['fieldOfStudy','Field of study','text'],['professionalExperienceYears','Professional experience (years)','number'],['internshipExperienceMonths','Internship experience (months)','number'],['cgpaValue','CGPA','number'],['cgpaScale','CGPA grading scale','number']]
export default function CandidateProfile({token,onUnauthorized}){
 const resource=useResource('/api/resumes/candidate',token,onUnauthorized),prefs=useResource('/api/matches/preferences',token,onUnauthorized)
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null),[consent,setConsent]=useState(false),[errors,setErrors]=useState({})
 const toast=useToast()
 useEffect(()=>{if(!resource.data)return;const c=resource.data.profile?.confirmed||{},next={...c,cgpaValue:c.cgpa?.value??'',cgpaScale:c.cgpa?.scale??'',locationPreferences:c.locationPreferences||[],confirmedSkills:c.confirmedSkills||[]};setDraft(next);setOriginal(next)},[resource.data])
 const update=(k,v)=>{setDraft(d=>({...d,[k]:v}));setConsent(false);setErrors(e=>({...e,[k]:null}))}
 async function save(e){e.preventDefault();const validation={}
  for(const [k,,type] of fields){const v=draft[k];if(type==='number'&&v!==undefined&&v!==''){const n=Number(v);if(!Number.isFinite(n)||n<0)validation[k]='Enter a non-negative number.';if(k==='graduationYear'&&(!Number.isInteger(n)||n<1950||n>2100))validation[k]='Enter a four-digit year from 1950 to 2100.';if(k==='professionalExperienceYears'&&n>60)validation[k]='Use 0–60 years.';if(k==='internshipExperienceMonths'&&n>120)validation[k]='Use 0–120 months.'}}
  if((draft.cgpaValue==='')!==(draft.cgpaScale===''))validation.cgpaValue='Provide both CGPA and grading scale, or leave both blank.'
  if(draft.cgpaValue!==''&&(Number(draft.cgpaScale)<=0||Number(draft.cgpaValue)>Number(draft.cgpaScale)))validation.cgpaValue='CGPA must not exceed a positive grading scale.'
  setErrors(validation);if(Object.keys(validation).length)return
  setBusy(true);setNotice(null)
  try{const confirmed={};for(const [k,,type]of fields)if(!k.startsWith('cgpa')&&draft[k]!==undefined&&draft[k]!=='')confirmed[k]=type==='number'?Number(draft[k]):draft[k]
   for(const k of ['locationPreferences','confirmedSkills'])confirmed[k]=draft[k]||[]
   for(const k of ['onsiteAvailable','internshipAvailable'])if(draft[k]!==undefined&&draft[k]!=='')confirmed[k]=String(draft[k])==='true'
   if(draft.cgpaValue!=='')confirmed.cgpa={value:Number(draft.cgpaValue),scale:Number(draft.cgpaScale)}
   await apiRequest('/api/resumes/candidate',{token,method:'POST',body:confirmed});setOriginal(draft);setConsent(false);toast('Confirmed facts saved. Rematch to evaluate the updated profile.');setNotice({tone:'success',text:'Your explicit changes are saved. Rematch stored jobs to refresh recommendations.'})
  }catch(error){setNotice({tone:'error',text:error.message});if(error.status===401)onUnauthorized()}finally{setBusy(false)}
 }
 async function suggest(){setBusy(true);try{const r=await apiRequest('/api/resumes/candidate/suggest',{token,method:'POST'});update('confirmedSkills',r.suggestions.confirmedSkills);setNotice({text:'Skill suggestions are a draft only. Review them and explicitly save to confirm.'})}catch(e){setNotice({tone:'error',text:e.message});if(e.status===401)onUnauthorized()}finally{setBusy(false)}}
 const dirty=Boolean(draft&&original&&JSON.stringify(draft)!==JSON.stringify(original))
 useUnsavedChanges(dirty,()=>{setDraft(original);setConsent(false)})
 if(resource.error)return <Notice tone="error" title="Confirmed facts unavailable">{resource.error.message}</Notice>
 if(!draft)return <LoadingState label="Loading confirmed profile"/>
 return <section className="profile-section"><div className="section-heading"><h2>Confirmed candidate facts</h2><Badge tone="success">You control these facts</Badge></div><p className="secondary-text">These facts establish eligibility. Preferences and resume suggestions never change them automatically.</p>
 <AvailabilityWarning profile={original} preferences={prefs.data?.preferences}/>
 {notice&&<Notice tone={notice.tone} title="Candidate profile">{notice.text}</Notice>}
 <form onSubmit={save}><div className="availability-card"><div><Icon name="calendar"/><h3>Internship availability</h3><p>Your saved answer: <strong>{original?.internshipAvailable===true?'Available':original?.internshipAvailable===false?'Not available':'Not confirmed'}</strong></p><small>Changing the selection is a draft until you confirm and save below.</small></div><label>Available for an internship<select aria-label="Available for an internship" value={draft.internshipAvailable===undefined?'':String(draft.internshipAvailable)} disabled={busy} onChange={e=>update('internshipAvailable',e.target.value)}><option value="">Not confirmed</option><option value="true">Yes</option><option value="false">No</option></select></label></div>
 <div className="profile-fields">{fields.map(([k,label,type])=><label key={k}>{label}<input type={type} step={k==='graduationYear'?'1':'any'} min={type==='number'?'0':undefined} maxLength={type==='text'?120:undefined} value={draft[k]??''} disabled={busy} aria-invalid={!!errors[k]} aria-describedby={errors[k]?k+'-error':undefined} onChange={e=>update(k,e.target.value)}/>{errors[k]&&<small className="field-error" id={k+'-error'}>{errors[k]}</small>}</label>)}<label>Available for onsite work<select aria-label="Available for onsite work" value={draft.onsiteAvailable===undefined?'':String(draft.onsiteAvailable)} onChange={e=>update('onsiteAvailable',e.target.value)}><option value="">Not confirmed</option><option value="true">Yes</option><option value="false">No</option></select></label></div>
 <TagInput label="Confirmed skills" value={draft.confirmedSkills} onChange={v=>update('confirmedSkills',v)} disabled={busy}/>
 <TagInput label="Confirmed location preferences" value={draft.locationPreferences} onChange={v=>update('locationPreferences',v)} disabled={busy}/>
 <p className="caption">Professional experience excludes internships and academic projects. Unknown fields may stay blank. Saving a cleared field restores unknown.</p>
 <div className="save-bar">{dirty&&<span className="save-state">Unsaved changes</span>}<label className="match-checkbox"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={!dirty||busy}/>I confirm these changed facts are accurate.</label><button className="button primary" disabled={busy||!dirty||!consent}>{busy?'Saving…':'Save confirmed facts'}</button></div>
 <button type="button" className="text-button" disabled={busy} onClick={suggest}><Icon name="spark" size={15}/>Suggest skills from saved resume</button></form></section>
}
