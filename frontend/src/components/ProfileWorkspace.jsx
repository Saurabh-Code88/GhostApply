import {useNavigationGuard} from './UnsavedChanges.jsx'
import {WorkspaceTabs} from './ProductControls.jsx'
import {useState} from 'react'
import {PageHeading,Icon} from './ui.jsx'
import CandidateProfile from './CandidateProfile.jsx'
import ResumeWorkspace from './ResumeWorkspace.jsx'
import MatchPreferences from './MatchPreferences.jsx'
export default function ProfileWorkspace(props){
 const guard=useNavigationGuard()
 const [tab,setTab]=useState(props.initialTab||'facts')
 return <><PageHeading eyebrow="YOUR FOUNDATION" title="Your profile, on your terms." description="Keep confirmed facts accurate and your search focused. Nothing changes without your explicit save." actions={<button className="button secondary" onClick={()=>props.onNavigate('automation')}><Icon name="clock" size={16}/>Automation settings</button>}/><WorkspaceTabs label="Profile sections" choices={[['facts','Candidate facts'],['preferences','Search preferences'],['resume','Resume']]} value={tab} onChange={next=>guard(()=>setTab(next))}/><div role="tabpanel">{tab==='facts'?<CandidateProfile {...props}/>:tab==='preferences'?<MatchPreferences {...props}/>:<ResumeWorkspace {...props} embedded/>}</div></>
}
