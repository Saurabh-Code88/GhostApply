import test from 'node:test'
import assert from 'node:assert/strict'
import {createHybridRag} from '../src/services/hybridRag.js'
import {selectEligibilityEvidence,qualificationClauses,selectQualificationPassages} from '../src/services/qualificationEvidence.js'
import {analyzeCandidate} from '../src/services/candidateEligibility.js'
const owner='u_1700000000000_alice',other='u_1700000000000_bob'
const profile={confirmed:{graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science',onsiteAvailable:true,internshipAvailable:true},updatedAt:'synthetic'}
function fixture({crowded=false,stale=false}={}){
 const jobs=[],chunks=[]
 for(let i=0;i<(crowded?10:1);i++){
  const id='job'+i,rubrik=i===(crowded?9:0),parts=[]
  for(let n=0;n<4;n++)parts.push('Requirements\n'+Array.from({length:9},(_,k)=>`Python professional experience and internship availability requirement ${i}-${n}-${k}: ${'substantive technical work '.repeat(8)}required.`).join('\n'))
  if(rubrik)parts.push('Minimum eligibility criteria\n2027 graduates of Circuital branches only\nCGPA 8 and above')
  jobs.push({jobId:id,title:rubrik?'Software Engineer (CPD) - Winter Intern':'Software Engineer Intern',company:rubrik?'Rubrik':'Fixture',description:parts.join('\n'),documentHash:'h'+i,applicationUrl:'https://example.invalid/'+id})
  parts.forEach((text,n)=>chunks.push({jobId:id,chunkId:id+'c'+n,chunkIndex:n,documentHash:'h'+i,text,similarity:1-i/20}))
 }
 let reads=0
 const store={eligibleJobs:async id=>id===owner?jobs:[],resume:async()=>null,candidates:async(id,eligible)=>({vector:chunks.filter(c=>eligible.some(j=>j.jobId===c.jobId)&&c.chunkIndex===0),keyword:[]}),passages:async id=>id===owner?chunks:[],verify:async(id,refs)=>id===owner?refs.filter(c=>!stale||c.chunkIndex!==4).map(c=>({...c,applicationUrl:'https://example.invalid/'+c.jobId})):[]}
 const service=createHybridRag({store,candidateProfiles:{get:async id=>{assert.equal(id,owner);reads++;return profile}},embeddings:{embed:async()=>[]},generator:async context=>{assert.ok(context.characters<=16000);assert.ok(context.payload.untrustedJobs.every(j=>j.chunks.every(c=>!c.sourceId.includes('-R'))));return {status:'unavailable'}}})
 return {service,jobs,chunks,profileReads:()=>reads}
}
test('full-document mandatory cohort remains citable outside semantic and qualification display shortlists',async()=>{
 const f=fixture(),selected=selectQualificationPassages(f.jobs[0].description,f.chunks)
 assert.equal(selected.length,4);assert.ok(selected.every(c=>c.chunkIndex!==4))
 const r=await f.service.search(owner,{query:'software internships',useResume:true,limit:10}),j=r.jobs[0]
 assert.equal(j.candidateEligibility.status,'known_conflict')
 const c=j.candidateEligibility.conflicts.find(c=>c.field==='graduationYear');assert.equal(c.candidateValue,2026);assert.deepEqual(c.expected,[2027])
 assert.ok(c.sourceIds.every(id=>r.sources.some(s=>s.sourceId===id&&s.jobId===j.jobId)))
 assert.ok(j.eligibilityEvidence.some(p=>p.sourceId===c.sourceIds[0]&&p.text.includes(c.evidence)))
})
test('crowded shared AI context cannot overwrite a later Rubrik cohort conflict, including mocked Ask',async()=>{
 const f=fixture({crowded:true})
 for(const action of ['search','ask']){const r=await f.service[action](owner,{query:'software internships',useResume:true,limit:10}),j=r.jobs.find(j=>j.company==='Rubrik');assert.ok(j);assert.equal(j.candidateEligibility.status,'known_conflict');assert.ok(j.candidateEligibility.conflicts.some(c=>c.field==='graduationYear'&&c.sourceIds.length))}
})
test('eligibility scans beyond the 240 displayed-clause limit',()=>{
 const description='Requirements\n'+Array.from({length:260},(_,i)=>`Python required in technical component ${i}.`).join('\n')+'\n2027 graduates only',job={jobId:'j',title:'Intern',documentHash:'h',description}
 assert.ok(!qualificationClauses(description,{completeSource:true}).some(f=>f.text==='2027 graduates only'))
 const r=selectEligibilityEvidence(job,[{jobId:'j',chunkId:'cohort',documentHash:'h',text:'2027 graduates only'}])
 assert.equal(analyzeCandidate(r.records,profile).status,'known_conflict')
 const clauses=Array.from({length:10},(_,i)=>`Professional experience requirement ${i}.`).concat('2027 graduates only'),many={...job,description:'Requirements\n'+clauses.join('\n')}
 const bounded=selectEligibilityEvidence(many,clauses.map((text,i)=>({jobId:'j',chunkId:'c'+i,documentHash:'h',text})))
 assert.equal(bounded.sources.length,8);assert.ok(bounded.records.find(r=>r.text==='2027 graduates only').sourceIds.length)
})
test('uncitable full-document requirements report verification rather than fabricated conflicts',()=>{
 const job={jobId:'j',title:'Intern',description:'Requirements\n2027 graduates only',documentHash:'h'}
 const selected=selectEligibilityEvidence(job,[{jobId:'j',chunkId:'wrong-hash',documentHash:'stale',text:job.description},{jobId:'other',chunkId:'foreign',documentHash:'h',text:job.description}]),r=analyzeCandidate(selected.records,profile)
 assert.equal(r.status,'needs_verification');assert.equal(r.conflicts.length,0);assert.ok(r.requirements[0].citationUnavailable);assert.deepEqual(r.requirements[0].sourceIds,[]);assert.match(r.requirements[0].reason,/could not be matched/)
})
test('eligibility citation freshness is verified independently of primary semantic passages',async()=>{
 const f=fixture({stale:true}),r=await f.service.search(owner,{query:'internships',useResume:true});assert.deepEqual(r.jobs,[]);assert.deepEqual(r.sources,[])
})
test('owner isolation and non-personalized search retain existing behavior',async()=>{
 const f=fixture(),plain=await f.service.search(owner,{query:'internships'});assert.equal(plain.jobs[0].candidateEligibility,undefined);assert.equal(f.profileReads(),0)
 const foreign=await f.service.search(other,{query:'internships'});assert.deepEqual(foreign.jobs,[])
})
test('academic enrollment, degree, literal field and institution do not become geographic checks',()=>{
 const records=qualificationClauses('Requirements\nPursuing B.E./B.Tech in Computer Science from a Tier 1 college.',{completeSource:true}).map(r=>({...r,sourceIds:['source']})),a=analyzeCandidate(records,profile)
 assert.ok(a.requirements.some(r=>r.field==='academicEnrollment'&&r.outcome==='unknown'))
 assert.ok(a.requirements.some(r=>r.field==='degree'&&r.outcome==='consistent'))
 assert.ok(a.requirements.some(r=>r.field==='fieldOfStudy'&&r.outcome==='consistent'))
 assert.ok(a.requirements.some(r=>r.field==='institution'&&r.outcome==='unknown'))
 assert.ok(a.requirements.every(r=>!['locationPreferences','geographicEligibility'].includes(r.field)))
 const academicOnly=analyzeCandidate([{text:'Bachelor degree only in Computer Science required.',classification:'required',sourceIds:['source']}],profile);assert.ok(academicOnly.requirements.every(r=>r.field!=='geographicEligibility'))
})
test('repeated availability is deduplicated while internship dates and duration remain distinct',()=>{
 const r={text:'Available for the full-time onsite internship from January 2027 to May 2027 for the entire duration.',classification:'required',sourceIds:['source'],jobTitle:'Intern'},a=analyzeCandidate([r,r,{...r,text:'Available for this internship.'}],profile)
 assert.equal(a.requirements.filter(r=>r.field==='internshipAvailable').length,1)
 assert.equal(a.requirements.filter(r=>r.field==='internshipDates').length,1)
 assert.equal(a.requirements.filter(r=>r.field==='internshipDuration').length,1)
 assert.equal(a.requirements.filter(r=>r.field==='onsiteAvailable').length,1)
})
test('history, milestones and funding remain available in raw sources rather than primary qualifications',()=>{
 const description='Company history\nWe raised Series B funding for Python tooling.\nIn 2020 our company announced a major milestone.\nRequirements\nPython programming required.'
 const selected=selectQualificationPassages(description,[{chunkId:'source',text:description,chunkIndex:0}])
 assert.ok(selected[0].text.includes('Series B'));assert.deepEqual(selected.flatMap(c=>c.facts).map(f=>f.text),['Python programming required.'])
})
