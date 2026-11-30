import { useEffect, useRef, useState } from 'react'
import { apiRequest, applicationUrl } from '../api.js'
const human = value => value?.replaceAll('_', ' ') || 'unknown'
export default function AskPanel({token,onUnauthorized}) {
  const [query,setQuery]=useState(''),[useResume,setUseResume]=useState(false),[filters,setFilters]=useState({})
  const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(null)
  const controller=useRef(null)
  useEffect(()=>{const abort=new AbortController();apiRequest('/api/rag/status',{token,signal:abort.signal}).then(setStatus).catch(f=>{if(f.status===401)onUnauthorized()});return()=>{abort.abort();controller.current?.abort()}},[token,onUnauthorized])
  async function run(action){
    if(busy)return
    setBusy(true);setError('');setResult(null);controller.current=new AbortController()
    try{setResult(await apiRequest('/api/rag/'+action,{token,method:'POST',signal:controller.current.signal,body:{query,filters,useResume,limit:5}}))}
    catch(failure){if(failure.name!=='AbortError'){setError(failure.message);if(failure.status===401)onUnauthorized()}}
    finally{setBusy(false)}
  }
  const filter=(key,value)=>setFilters(current=>{const next={...current};if(value)next[key]=value;else delete next[key];return next})
  const output=result?.generation?.output
  const summary=output||result?.evidenceSummary
  return <section className="ask-panel" aria-label="Ask AI">
    <h2>Search and Ask AI</h2>
    <p>Search current indexed Greenhouse jobs. Experience and location constraints are enforced conservatively; unknown eligibility is not a suitable match.</p>
    {status&&<p>Knowledge base: {status.indexedDocuments}/{status.availableDocuments} documents, {status.validChunks} chunks. Pending: {status.pendingDocuments}.</p>}
    <form onSubmit={event=>{event.preventDefault();run('search')}}>
      <label htmlFor="rag-question">What are you looking for?</label>
      <textarea id="rag-question" value={query} onChange={e=>setQuery(e.target.value)} maxLength={800} required rows={3} placeholder="React and TypeScript frontend roles in India" />
      <div className="toolbar">
        <label>Experience<select value={filters.experienceLevel||''} onChange={e=>filter('experienceLevel',e.target.value)}><option value="">Use question intent</option>{['entry_level','junior','internship','experienced','senior','unknown'].map(v=><option key={v} value={v}>{human(v)}</option>)}</select></label>
        <label>Location eligibility<select value={filters.locationEligibility||''} onChange={e=>filter('locationEligibility',e.target.value)}><option value="">Use question intent</option><option value="india">India</option><option value="india_remote">Explicit India remote</option><option value="unknown">Unknown only</option></select></label>
        <label>Role<select value={filters.roleCategory||''} onChange={e=>filter('roleCategory',e.target.value)}><option value="">Rank by question</option>{['backend','frontend','full_stack','software','ai_ml','devops','data','qa'].map(v=><option key={v} value={v}>{human(v)}</option>)}</select></label>
        <label><input type="checkbox" checked={useResume} onChange={e=>setUseResume(e.target.checked)} /> Use my resume (selected skills/projects)</label>
      </div>
      <p>Explicit filters override inferred intent. No constraints are silently relaxed.</p>
      <div className="toolbar"><button disabled={busy||!query.trim()}>Search jobs</button><button type="button" disabled={busy||!query.trim()} onClick={()=>run('ask')}>Ask AI using evidence</button></div>
    </form>
    {busy&&<p role="status">Retrieving current evidence{useResume?' with selected resume evidence':''}...</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&<>
      <p>Applied constraints: {Object.entries(result.intent.strict).map(([key,value])=>human(key)+': '+human(String(value))).join('; ')||'None; ranking preferences only'}.</p>
      <p role="status">Retrieval: {human(result.retrieval.mode)}{result.retrieval.degradedReason?' (local embeddings unavailable or query too long; keyword results only)':''}. AI: {human(result.generation.status)}.</p>
      {result.generation.status==='rate_limited'&&<p>AI rate limit reached. Retry after {result.generation.retryAfterSeconds} seconds. Real search results remain available.</p>}
      {result.generation.status==='invalid_output'&&<p>AI selection rejected by evidence validation. Showing retrieval-only evidence.</p>}
      {result.generation.status==='unavailable'&&<p>AI provider unavailable. Showing retrieval-only evidence.</p>}
      {result.answer&&<article className="card"><h3>{output?'Accepted AI evidence selection':'Search response'}</h3><p className="description">{result.answer}</p>{output&&<p>Citations: {output.citations.map(id=><a key={id} href={'#source-'+id} style={{marginRight:8}}>{id}</a>)}</p>}</article>}
      {summary&&summary.qualificationEvidence.length>0&&<div className="card"><h3>{output?'AI-selected source evidence':'Source-backed retrieval summaries'}</h3><p>{summary.label}</p>{output&&output.recommendations.map(item=><p key={item.jobId}>{result.jobs.find(j=>j.jobId===item.jobId)?.title} [{item.sourceIds.join(', ')}]</p>)}
        {[['required','Required qualifications'],['preferred','Preferred qualifications'],['responsibility','Responsibilities / mentioned technologies'],['unknown','Other mentioned technologies / uncertain qualifications']].map(([kind,label])=>{
          const facts=(summary.qualificationEvidence||[]).filter(f=>f.classification===kind)
          return facts.length>0&&<section key={kind}><h4>{label}</h4>{facts.map((f,i)=><p key={i}>{result.jobs.find(j=>j.jobId===f.jobId)?.title}: {f.text} {f.sourceIds.map(id=><a key={id} href={'#source-'+id}>[{id}] </a>)}</p>)}</section>
        })}
        {summary.matchedSkills.length>0&&<section><h4>Query-relevant or resume-evidenced skills</h4>{summary.matchedSkills.map((s,i)=><p key={i}>{result.jobs.find(j=>j.jobId===s.jobId)?.title}: {s.skill} — {s.basis==='query_relevance'?'Query relevance; candidate proficiency not established':'Evidenced in selected resume; not independently verified'} [{s.sourceIds.join(', ')}]</p>)}</section>}
        {summary.missingSkills.length>0&&<section><h4>Requirements not evidenced in the resume</h4>{summary.missingSkills.map((s,i)=><p key={i}>{result.jobs.find(j=>j.jobId===s.jobId)?.title}: {s.skill} [{s.sourceIds.join(', ')}]</p>)}</section>}
        {output?.eligibilityConcerns.length>0&&<section><h4>Eligibility concerns — source excerpts</h4>{output.eligibilityConcerns.map((c,i)=><p key={i}>{result.jobs.find(j=>j.jobId===c.jobId)?.title}: {c.text} [{c.sourceIds.join(', ')}]</p>)}</section>}
        {summary.limitations.map((text,i)=><p key={i}>{text}</p>)}
      </div>}
      {!result.jobs.length&&<p>No eligible indexed results for the current constraints. Broader alternatives have not been substituted.</p>}
      {result.jobs.map(job=><article className="card" key={job.jobId}>
        <h3>{job.title}</h3><p>{job.company} - {job.location||'Location unknown'}</p>
        <p>Experience review: {human(job.eligibilityReview.experience)}; minimum stated experience: {job.eligibilityReview.minimumYears===null?'not established':job.eligibilityReview.minimumYears+' years'}. Geographic eligibility: {human(job.eligibilityReview.geography)}.</p>
        <p>Technical cosine similarity: {job.similarity===null?'not available':job.similarity.toFixed(3)}. This is not hiring probability or confirmed eligibility.</p>
        {job.evidence.map(chunk=><details id={'source-'+chunk.sourceId} key={chunk.chunkId} open><summary>{chunk.sourceId} - supporting evidence</summary><p className="description">{chunk.text}</p></details>)}
        {applicationUrl(job.applicationUrl)&&<a href={applicationUrl(job.applicationUrl)} target="_blank" rel="noopener noreferrer">Original job application</a>}
      </article>)}
      {result.sources.length>0&&<nav aria-label="Verified job sources"><h3>Verified sources</h3>{result.sources.map(source=>applicationUrl(source.applicationUrl)&&<p key={source.sourceId}><a href={applicationUrl(source.applicationUrl)} target="_blank" rel="noopener noreferrer">{source.sourceId}: {source.title} - {source.company}</a></p>)}</nav>}
      <p>Source identities and current ownership are verified; this does not independently verify every AI claim. Check original job requirements.</p>
    </>}
  </section>
}
