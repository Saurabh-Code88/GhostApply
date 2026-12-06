import test from 'node:test'
import assert from 'node:assert/strict'
import {scoreMatch} from '../src/services/matchScoring.js'
import {reviewExperience} from '../src/utils/jobClassification.js'
import {classifyRoleFamily,classifyCareerLevel,createRoleClassifier} from '../src/services/roleIntelligence.js'
import {selectDiscoveryJobs,persistDiscoveryResults,publicApiRequest} from '../src/services/queryDiscovery.js'
import {extractCareerPage} from '../src/services/careerExtraction.js'
const profile={confirmed:{professionalExperienceYears:0,internshipExperienceMonths:6,internshipAvailable:false,graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science',confirmedSkills:['Python','React','JavaScript','Node.js']}}
const preferences={targetRoles:['Software Engineer','Backend Developer'],excludedRoles:['Staff Engineer'],employmentTypes:['internship','full_time']}
const base={id:'job',documentHash:'hash',company:'Synthetic employer',location:'India',title:'Backend Engineer',description:'Required:\nNo professional experience required.\nPython required.'}
test('role-family hierarchy normalizes abbreviations and recognizes engineering specializations without department leakage',()=>{
 for(const title of ['SDE Intern - Frontend','SWE I, Front End','Software Engineer, UI Developer']){const r=scoreMatch({...base,title},profile,preferences,.9);assert.equal(r.components.role,1)}
 for(const title of ['Business Solutions Partner - Enterprise AI','Salesforce Developer','FPGA Developer','SDE (Automation & Quality Focus)'])assert.equal(scoreMatch({...base,title},profile,preferences,1).opportunityClass,'unsuitable')
 assert.equal(classifyRoleFamily({title:'SWE - Fullstack'}).primary,'full_stack')
})
test('high semantic and skill overlap never override senior scope, missing mandatory tenure or explicit internship unavailability',()=>{
 for(const title of ['Staff Engineer, Software','Full-Stack Engineer III','SDE III','Sr. AI Engineer','Software Engineer II']){const r=scoreMatch({...base,title},profile,preferences,1);assert.equal(r.opportunityClass,'unsuitable');assert.equal(r.score,null);assert.equal(r.strong,false)}
 assert.equal(scoreMatch({...base,title:'Backend Interns'},profile,preferences,1).opportunityClass,'unsuitable')
})
test('tenure preference modifiers are attached to tenure, not to later employer or technology preferences',()=>{
 const r=scoreMatch({...base,description:'Required:\n4+ years of experience as a full stack engineer in tech-based companies, preferably start-ups.'},profile,preferences,1)
 assert.equal(r.opportunityClass,'unsuitable');assert.equal(r.experience.minimumYears,4)
 const p=reviewExperience('Backend Engineer','Preferred:\n2 years of Python experience preferred.\nRequired:\nNo professional experience required.')
 assert.equal(p.minimumYears,0);assert.equal(p.preferredYears,2)
 const unrelated=scoreMatch({...base,description:'Required:\n4+ years of professional software experience required.\nPreferred:\nAcademic projects and internships count as relevant portfolio work.'},profile,preferences,1)
 assert.equal(unrelated.opportunityClass,'unsuitable')
})
test('full source parses spelled numbers, or-more tenure, ML engineering and standalone experience headings',()=>{
 assert.equal(reviewExperience('Security Engineer','Six or more years in security engineering').minimumYears,6)
 assert.equal(reviewExperience('ML Engineer','3–5 years in ML engineering or MLOps').minimumYears,3)
 assert.equal(reviewExperience('Frontend Developer','Experience:\n0-1 Year').minimumYears,0)
 assert.equal(reviewExperience('Engineer','Founded in 2020 with 50 years of combined industry experience.').minimumYears,null)
})
test('employer-declared mid-level scope is evidence, not a guessed minimum',()=>{
 const j={...base,title:'Software Engineer',description:'Level: IC – Mid-Level\nBuild APIs.'},r=scoreMatch(j,profile,preferences,1)
 assert.equal(r.opportunityClass,'unsuitable');assert.equal(r.experience.minimumYears,null);assert.ok(classifyCareerLevel(j).evidence.some(r=>r.origin==='employer_declared_level'))
})
test('zero minimum and alternative language options do not create a false all-skills requirement',()=>{
 const r=scoreMatch({...base,description:'Required:\n0-2 years of professional software engineering experience.\nProficiency in at least one language such as Python, Java or Node.js.'},profile,preferences,.8)
 assert.equal(r.opportunityClass,'compatible');assert.deepEqual(r.missingRequiredSkills,[])
 const framework=scoreMatch({...base,description:'Required:\nNo professional experience required.\nExpertise in at least one popular Python framework (like Django, Flask or Pyramid).'},profile,preferences,.8)
 assert.equal(framework.opportunityClass,'promising');assert.ok(framework.missingRequiredSkills.includes('Django'))
})
test('unknown experience, remote eligibility and conflicting foreign workplace evidence stay uncertain',()=>{
 assert.equal(scoreMatch({...base,description:'Build APIs.'},profile,preferences,1).opportunityClass,'promising')
 assert.equal(scoreMatch({...base,description:base.description+'\nCollaborate in-person with a talented team in San Jose.'},profile,preferences,1).opportunityClass,'promising')
})
test('query-driven discovery preserves strict eligibility and candidate facts',()=>{
 const context=structuredClone({profile,preferences}),before=JSON.stringify(context)
 const selected=selectDiscoveryJobs([base,{...base,id:'senior',title:'Software Engineer III'},{...base,id:'foreign',location:'USA'},{...base,id:'intern',title:'Frontend Intern'}],'Fresher software jobs in India',context)
 assert.deepEqual(selected.map(r=>r.job.id),['job']);assert.equal(JSON.stringify(context),before)
})
test('query ingestion uses owner-scoped fenced writes and never claims authoritative absences',async()=>{
 const calls=[],source={provider:'ashby',token:'synthetic',label:'Synthetic'},s={id:'source',provider:'ashby',boardtoken:'synthetic'}
 const store={add:async(owner)=>{calls.push(owner);return s},create:async(owner)=>({id:'run'}),claim:async()=>({id:'run',owner:'owner',token:'lease'}),pending:async()=>[{id:'fetch'}],begin:async()=>s,heartbeat:async()=>true,save:async(lease)=>{assert.equal(lease.owner,'owner');return 'inserted'},completeSource:async(_l,_f,result,authority)=>{assert.equal(authority,false);assert.equal(result.snapshot.lifecycleAuthoritative,false)},finish:async()=>{}}
 const r=await persistDiscoveryResults('owner',[{source,result:{snapshot:{lifecycleAuthoritative:true},counts:{}},selected:[{job:base}],query:'fresher'}],{store})
 assert.equal(r.inserted,1);assert.deepEqual(calls,['owner'])
})
test('an official job-detail page with career contact instructions is importable, but closed listings are not',()=>{
 const html='<main><h1>Frontend Developer</h1><div>Noida, India</div><div>Full-time</div><h4>Requirements</h4><p>No professional experience required. JavaScript required. Work with the frontend engineering team on accessible interfaces and responsive web applications with testing and code reviews.</p><a href="mailto:careers@example.com">Contact careers</a></main>'
 const r=extractCareerPage(html,'https://example.com/career/frontend-developer');assert.equal(r.jobs.length,1);assert.equal(r.jobs[0].raw.applicationUrl,'https://example.com/career/frontend-developer');assert.equal(r.jobs[0].raw.jobLocation.address,'Noida, India')
 assert.equal(extractCareerPage(html.replace('</main>','<p>Applications Closed</p></main>'),'https://example.com/career/frontend-developer').jobs.length,0)
})
test('public API fetch cannot be reused as arbitrary-career SSRF transport',()=>{assert.throws(()=>publicApiRequest('https://untrusted.example/robots.txt',{}),/UNSUPPORTED_API_HOST/)})
test('ambiguous engineering titles can use actual local role vectors without inventing a role on low confidence',async()=>{
 const v=Array(384).fill(0);v[0]=1;const classify=createRoleClassifier({embed:async()=>v})
 assert.equal((await classify({title:'Product Engineer'})).primary,'unknown')
})
