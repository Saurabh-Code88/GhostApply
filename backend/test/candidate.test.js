import test from 'node:test'
import assert from 'node:assert/strict'
import {understandQuery} from '../src/services/queryIntent.js'
import {eligible} from '../src/services/jobEligibility.js'
import {qualificationClauses,selectQualificationPassages} from '../src/services/qualificationEvidence.js'
import {analyzeCandidate} from '../src/services/candidateEligibility.js'
import {validateCandidateProfile,createCandidateProfileStore} from '../src/services/candidateProfile.js'
import {buildContext} from '../src/services/ragContext.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {classifyRole} from '../src/utils/jobDocument.js'
const record=(text,classification='required')=>({text,classification,sourceId:'J1-C1',sourceIds:['J1-C1']})
const analyze=(text,confirmed,classification)=>analyzeCandidate([record(text,classification)],{confirmed})
test('multiple requested roles use explicit alternatives with numeric ranges',()=>{
 const i=understandQuery({query:'Find junior backend and full stack developer jobs requiring 0–2 years of experience.'})
 assert.deepEqual(i.strict.roleCategories,['backend','full_stack']);assert.equal(i.strict.roleCategory,undefined);assert.equal(i.strict.minExperienceYears,0);assert.equal(i.strict.maxExperienceYears,2)
 for(const roleCategory of ['backend','full_stack'])assert.ok(eligible({title:'Junior '+(roleCategory==='backend'?'Backend':'Full Stack')+' Engineer',roleCategory,description:'0–2 years of professional experience.'},i.strict))
 assert.equal(eligible({title:'Junior Frontend Engineer',roleCategory:'frontend',description:'0–2 years of professional experience.'},i.strict),false)
})
test('QA synonyms establish strict role intent while technologies preserve broad search',()=>{
 for(const title of ['Quality Engineering Intern','Software Tester','Test Automation Engineer'])assert.equal(classifyRole(title),'qa')
 for(const word of ['QA','quality engineering','software testing','SDET','test engineer'])assert.equal(understandQuery({query:'entry-level '+word+' jobs in India'}).strict.roleCategory,'qa')
 for(const query of ['React TypeScript opportunities','Kubernetes Python jobs']){const i=understandQuery({query});assert.equal(i.strict.roleCategory,undefined);assert.equal(i.strict.roleCategories,undefined);assert.ok(i.preferences.skills.length)}
})
test('boilerplate section ends at real requirement headings rather than hiding academic restrictions',()=>{
 const facts=qualificationClauses('Our Technology\nCompany marketing.\nRequirements:\nPython required.\nMinimum eligibility criteria\n2027 graduates only\nCGPA 8 and above')
 assert.deepEqual(facts.map(f=>f.text),['Python required.','2027 graduates only','CGPA 8 and above']);assert.ok(facts.every(f=>f.classification==='required'))
})
test('explicit role selection and null override all inferred role alternatives',()=>{
 for(const filters of [{roleCategory:'qa'},{roleCategory:null},{roleCategories:['frontend','qa']},{roleCategories:null}]){
  const i=understandQuery({query:'junior backend and full stack developer',filters});assert.deepEqual(i.strict.roleCategory,filters.roleCategory??undefined);assert.deepEqual(i.strict.roleCategories,filters.roleCategories??undefined)
 }
 assert.throws(()=>understandQuery({query:'developer',filters:{roleCategory:'qa',roleCategories:['backend']}}))
})
test('explicit experience replaces both inferred range bounds and reversed ranges fail',()=>{
 const i=understandQuery({query:'junior backend 0–2 years',filters:{experienceLevel:'senior'}});assert.equal(i.strict.maxExperienceYears,undefined);assert.equal(i.strict.minExperienceYears,undefined)
 for(const query of ['backend 3–1 years','backend 45–50 years'])assert.throws(()=>understandQuery({query}))
})
test('general software engineering excludes nonspecific trade operations metadata',()=>{
 const i=understandQuery({query:'entry-level software engineering jobs in India'})
 assert.equal(eligible({title:'Trade Operations Engineer',roleCategory:'software',location:'India',description:'0–2 years of experience.'},i.strict),false)
})
test('qualification headings and responsibilities retain separate status',()=>{
 const f=qualificationClauses('What It Takes?\nPursuing a degree in Computer Science.\nKey Responsibilities:\nBuild Python APIs.\nEven better if you have\nDocker experience.')
 assert.deepEqual(f.map(r=>r.classification),['required','responsibility','preferred']);assert.ok(f.every(r=>!r.text.endsWith('?')))
})
test('testimonials, boilerplate, headings and incomplete trailing clauses are suppressed',()=>{
 const f=qualificationClauses('Requirements\nPython required.\nExperience with\nLife as an intern at HackerRank\nMy internship at Fixture was wonderful.\nOur past interns share what the experience was really like:\nI built APIs and loved the culture.')
 assert.deepEqual(f.map(r=>r.text),['Python required.'])
})
test('duplicate and overlapping source clauses are displayed once without invented completions',()=>{
 const text='Requirements\nPython and SQL experience required.\nPython and SQL experience required.\nExperience with distributed'
 const c={text,chunkId:'c1',chunkIndex:0,documentHash:'h'},selected=selectQualificationPassages(text,[c,{...c,chunkId:'c2',chunkIndex:1}])
 assert.equal(selected.flatMap(c=>c.facts).filter(f=>f.text==='Python and SQL experience required.').length,1)
 const full='Requirements\nExperience with distributed systems and Python is required.'
 assert.deepEqual(selectQualificationPassages(full,[{...c,text:'Experience with distributed systems'}]),[])
})
test('academic cohort conflict requires a confirmed graduation year and mandatory evidence',()=>{
 const a=analyze('2027 graduates of Circuital branches only',{graduationYear:2026});assert.equal(a.status,'known_conflict');assert.deepEqual(a.conflicts[0].sourceIds,['J1-C1']);assert.equal(a.conflicts[0].candidateValue,2026)
 assert.equal(analyze('2027 graduates only',{}).status,'needs_verification')
 assert.equal(analyze('2027 graduates preferred',{graduationYear:2026},'preferred').conflicts.length,0)
 assert.equal(analyze('Available from January 2027 to May 2027 for the internship.',{graduationYear:2026}).conflicts.length,0)
})
test('CGPA conflicts require identical explicit scales; unknown scales and values need verification',()=>{
 assert.equal(analyze('CGPA 8/10 and above',{cgpa:{value:7.5,scale:10}}).status,'known_conflict')
 for(const [text,confirmed] of [['CGPA 8 and above',{cgpa:{value:7,scale:10}}],['CGPA 8/10 and above',{}],['CGPA 8/10 and above',{cgpa:{value:3,scale:4}}]])assert.equal(analyze(text,confirmed).status,'needs_verification')
})
test('preferred degrees and alternative acceptable degrees are not exclusive mandatory mismatches',()=>{
 assert.equal(analyze('Master degree preferred',{degree:'Bachelor'},'preferred').conflicts.length,0)
 assert.equal(analyze('Bachelor or Master degree required',{degree:'Master'}).status,'no_known_conflicts')
 assert.equal(analyze('Master degree required',{degree:'Bachelor'}).status,'known_conflict')
 assert.equal(analyze('Master degree or equivalent experience',{degree:'Bachelor'}).status,'needs_verification')
 assert.equal(analyze('Master degree or 2 years of professional experience required',{degree:'Bachelor',professionalExperienceYears:0}).conflicts.length,0)
 assert.equal(analyze('2026–2028 graduates only',{graduationYear:2027}).conflicts.length,0)
})
test('professional tenure cannot be supplied by internship or project experience',()=>{
 assert.equal(analyze('2 years of professional experience required',{internshipExperienceMonths:36}).status,'needs_verification')
 assert.equal(analyze('2 years of professional experience required',{professionalExperienceYears:0,internshipExperienceMonths:36}).status,'known_conflict')
 assert.equal(analyze('2 years of professional experience required',{professionalExperienceYears:2}).status,'no_known_conflicts')
})
test('availability compares known booleans and preserves unknown specific internship dates',()=>{
 assert.equal(analyze('Available for the onsite internship from January 2027 to May 2027',{internshipAvailable:false,onsiteAvailable:false}).status,'known_conflict')
 assert.equal(analyze('Available for the onsite internship from January 2027 to May 2027',{internshipAvailable:true,onsiteAvailable:true}).status,'needs_verification')
 assert.equal(analyze('Must be available for full-time employment starting January 2027',{internshipAvailable:true}).unknowns[0].field,'employmentAvailability')
})
test('missing skills and academic details do not become conflicts',()=>{
 const r=analyzeCandidate([record('Python programming required.'),record('Bachelor degree in Computer Science required.')],{confirmed:{confirmedSkills:[]}})
 assert.equal(r.conflicts.length,0);assert.equal(r.status,'needs_verification')
})
test('candidate profile bounds preserve unknowns and reject unsupported or unconfirmed metadata',()=>{
 assert.deepEqual(validateCandidateProfile({degree:null,onsiteAvailable:false,professionalExperienceYears:0}),{onsiteAvailable:false,professionalExperienceYears:0})
 for(const p of [{age:21},{graduationYear:'2026'},{cgpa:{value:11,scale:10}},{professionalExperienceYears:-1},{confirmedSkills:['Python','python']},{onsiteAvailable:'yes'}])assert.throws(()=>validateCandidateProfile(p))
})
test('candidate profile reads and upserts always parameterize the authenticated owner',async()=>{
 const queries=[],pool={query:async(text,values)=>{queries.push({text,values});return {rows:[{confirmed:{degree:'Bachelor'}}]}}},s=createCandidateProfileStore(pool),a='u_1700000000000_alice',b='u_1700000000000_bob'
 await s.save(a,{degree:'Bachelor'});await s.get(b)
 assert.equal(queries[0].values[0],a);assert.equal(queries[1].values[0],b);assert.match(queries[1].text,/WHERE userid=\$1/)
 await assert.rejects(s.save(a,{userId:b}),e=>e.code==='INVALID_CANDIDATE_PROFILE')
})
test('missing profile migration is reported without pretending a profile was saved',async()=>{
 const s=createCandidateProfileStore({query:async()=>{throw Object.assign(Error(),{code:'42P01'})}})
 await assert.rejects(s.get('u_1700000000000_alice'),e=>e.code==='CANDIDATE_PROFILE_NOT_ACTIVATED')
})
test('candidate and resume facts are absent from external context and evidence stays literal',()=>{
 const text='CGPA 8/10 and above',context=buildContext({intent:understandQuery({query:'internships'}),jobs:[{jobId:'j',candidateEligibility:{secret:'PRIVATE'},evidence:[{chunkId:'c',documentHash:'h',text,facts:[{...record(text),skills:[]},{...record('invented requirement'),skills:[]}]}]}]}, {skills:['PRIVATE'],passages:['SECRET']})
 assert.ok(!JSON.stringify(context.payload).includes('PRIVATE'));assert.ok(!JSON.stringify(context.payload).includes('SECRET'));assert.equal([...context.evidence.values()].length,1)
})
test('personalized retrieval ranks conflicts lower without hiding them; ordinary search never reads the profile',async()=>{
 const owner='u_1700000000000_alice',description='Requirements\n2027 graduates only',jobs=['a','b'].map(jobId=>({jobId,title:'Software Engineer Intern',description:jobId==='a'?description:description.replace('2027','2026'),documentHash:'h',applicationUrl:'https://example.invalid/'+jobId})),chunks=jobs.map((j,i)=>({jobId:j.jobId,chunkId:'c'+i,documentHash:'h',chunkIndex:0,text:j.description,similarity:1-i/10}));let profileReads=0
 const store={eligibleJobs:async()=>jobs,candidates:async()=>({vector:chunks,keyword:[]}),passages:async()=>chunks,verify:async()=>chunks.map(c=>({...c,applicationUrl:'https://example.invalid/'+c.jobId})),resume:async()=>null}
 const service=createHybridRag({store,embeddings:{embed:async()=>[]},candidateProfiles:{get:async()=>{profileReads++;return {confirmed:{graduationYear:2026},updatedAt:'v1'}}},getClient:()=>assert.fail('No provider')})
 const plain=await service.search(owner,{query:'Python internships'});assert.equal(plain.jobs[0].jobId,'a');assert.equal(profileReads,0)
 const personal=await service.search(owner,{query:'Python internships',useResume:true});assert.equal(personal.jobs[0].jobId,'b');assert.equal(personal.jobs[1].candidateEligibility.status,'known_conflict');assert.equal(personal.candidateSummary.hiddenByEligibility,0);assert.ok(personal.jobs[1].candidateEligibility.conflicts[0].sourceIds.every(id=>personal.sources.some(s=>s.sourceId===id&&s.jobId==='a')))
 const limited=await service.search(owner,{query:'Python internships',useResume:true,limit:1});assert.equal(limited.candidateSummary.lowerRanked.length,1);assert.equal(limited.candidateSummary.lowerRanked[0].status,'known_conflict')
})
test('profile changes during mocked generation discard candidate conclusions and private data never enters provider context',async()=>{
 const owner='u_1700000000000_alice',job={jobId:'a',title:'Intern',description:'Requirements\n2027 graduates only',documentHash:'h'},chunk={jobId:'a',chunkId:'c',text:job.description,chunkIndex:0,documentHash:'h'};let reads=0
 const store={eligibleJobs:async()=>[job],candidates:async()=>({vector:[chunk],keyword:[]}),passages:async()=>[chunk],verify:async()=>[{...chunk,applicationUrl:'https://example.invalid'}],resume:async()=>null}
 const service=createHybridRag({store,embeddings:{embed:async()=>[]},candidateProfiles:{get:async()=>({confirmed:{graduationYear:2026,confirmedSkills:['PRIVATE']},updatedAt:++reads===1?'v1':'v2'})},generator:async context=>{assert.ok(!JSON.stringify(context.payload).includes('PRIVATE'));return {status:'unavailable'}}})
 const result=await service.ask(owner,{query:'internships',useResume:true});assert.equal(result.candidateSummary.profileState,'changed_during_request');assert.equal(result.jobs[0].candidateEligibility.conflicts.length,0)
})
