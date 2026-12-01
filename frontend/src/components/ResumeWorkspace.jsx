import {useState} from 'react'
import {apiRequest} from '../api.js'
import {useResource} from '../hooks.js'
import {dateTime} from '../presentation.js'
import {Badge,Icon,LoadingState,Notice,PageHeading} from './ui.jsx'
export default function ResumeWorkspace({token,onUnauthorized}){
 const [revision,setRevision]=useState(0),resource=useResource('/api/resumes',token,onUnauthorized,revision)
 const [busy,setBusy]=useState(''),[message,setMessage]=useState(null),[file,setFile]=useState(null),[embeddingReady,setEmbeddingReady]=useState(null),[characters,setCharacters]=useState(null)
 async function upload(event){
  event.preventDefault();if(busy)return
  if(!file||file.size>5*1024*1024||!file.name.toLowerCase().endsWith('.pdf')){setMessage({tone:'error',title:'Choose a PDF up to 5 MB',text:'Only readable PDF resumes are accepted.'});return}
  setBusy('upload');setMessage(null)
  try{const result=await apiRequest('/api/resumes/upload',{token,method:'POST',body:new FormData(event.currentTarget)});setEmbeddingReady(result.embeddingReady);setCharacters(result.characters);setRevision(x=>x+1);setMessage({tone:'success',title:'Resume text saved',text:'Your PDF text is available for local personalization. Search and Ask AI do not require a separate resume embedding.'})}
  catch(error){setMessage({tone:'error',title:'Resume could not be saved',text:error.message});if(error.status===401)onUnauthorized()}
  finally{setBusy('')}
 }
 async function embed(){if(busy)return;setBusy('embed');setMessage(null)
  try{const result=await apiRequest('/api/resumes/embed',{token,method:'POST'});setEmbeddingReady(result.embeddingReady);setMessage({tone:'success',title:'Local embedding prepared',text:'The server confirmed that your resume embedding is ready.'})}
  catch(error){setEmbeddingReady(false);setMessage({tone:'error',title:'Embedding is not ready',text:error.message});if(error.status===401)onUnauthorized()}
  finally{setBusy('')}
 }
 const resume=resource.data?.resume
 return <><PageHeading eyebrow="YOUR PERSPECTIVE" title="A little context goes a long way." description="Add a resume for optional personalization. Discovering and browsing jobs never requires one."/>{message&&<Notice tone={message.tone} title={message.title}>{message.text}</Notice>}{resource.error&&<Notice tone="error" title="Resume status unavailable">{resource.error.message}</Notice>}
 <div className="resume-layout"><section className="surface resume-card"><div className="section-heading"><span className="section-icon"><Icon name="file"/></span><h2>Your resume</h2>{resume&&<Badge tone="success">Saved</Badge>}</div>{resource.loading&&!resource.data?<LoadingState label="Checking your resume" rows={1}/>:<div className="resume-status"><div><strong>{resume?'A resume is saved':'No resume added yet'}</strong><p>{resume?'Updated '+dateTime(resume.updatedAt):'Start with one readable PDF. You stay in control of personalization.'}</p></div><Icon name={resume?'check':'file'}/></div>}
 <form onSubmit={upload}><label className="upload-area"><span className="upload-symbol"><Icon name="upload" size={23}/></span><strong>{file?file.name:resume?'Choose a replacement PDF':'Choose your resume PDF'}</strong><span>PDF only · up to 5 MB</span><input type="file" name="resume" accept="application/pdf,.pdf" required disabled={!!busy} onChange={e=>setFile(e.target.files[0]||null)} aria-label="Choose PDF resume"/></label><button className="button primary" disabled={!!busy||!file}><Icon name="upload" size={16}/>{busy==='upload'?'Saving resume…':resume?'Replace resume text':'Save resume text'}</button></form>
 {characters!==null&&<p className="caption">{characters.toLocaleString()} characters extracted from your last upload.</p>}
 <div className="embedding-action"><div><h3>Optional legacy embedding</h3><p>{embeddingReady===true?'Confirmed ready in this session.':embeddingReady===false?'Not ready. Prepare a local embedding below.':'Saved embedding readiness is not reported on reload. You can prepare it explicitly below.'}</p></div><button className="button secondary" disabled={!!busy||!resume} onClick={embed}><Icon name="spark" size={15}/>{busy==='embed'?'Preparing…':'Prepare local embedding'}</button></div><p className="caption">Current evidence-based Search and Ask AI use saved resume text directly; this optional legacy vector is not required. Replacing a resume clears its previous vector.</p></section>
 <aside className="resume-explainer"><span className="section-icon"><Icon name="spark"/></span><h2>Your experience. Your choice.</h2><p>A resume gives local retrieval and skill-overlap checks more context. It does not generate a hiring probability or prove that you meet every requirement.</p><ol><li><strong>Save readable text</strong><span>Your PDF is processed by the backend. No resume content is displayed here.</span></li><li><strong>Opt in when searching</strong><span>Personalization is off by default in Ask AI. Turn it on only when you want to use your resume.</span></li><li><strong>Keep evidence in perspective</strong><span>“Not evidenced” means absent from selected passages, not that you lack a skill.</span></li></ol><div className="privacy-card"><Icon name="info" size={17}/><p>Some AI features may send selected resume evidence to an external provider through an explicit action. Current Ask AI keeps resume evidence local and sends only your question and job passages to Groq.</p></div></aside></div>
 </>
}
