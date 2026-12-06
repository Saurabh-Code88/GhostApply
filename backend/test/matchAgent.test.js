import test from 'node:test'
import assert from 'node:assert/strict'
import {scoreMatch,versionHash,MATCH_ALGORITHM,matchSkills} from '../src/services/matchScoring.js'
import {validateMatchPreferences,MATCH_WEIGHTS} from '../src/services/matchPreferences.js'
import {cosine} from '../src/services/matchAgent.js'
const profile={confirmed:{degree:'B.Tech',fieldOfStudy:'Computer Science',graduationYear:2026,professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','React','Node.js','Express','Python','SQL','MongoDB'],onsiteAvailable:true}}
const prefs={targetRoles:['Backend Engineer','Full Stack Developer','AI Engineer'],primarySkills:['JavaScript','Python'],preferredLocations:['India'],workplaceTypes:['remote','onsite'],employmentTypes:['full_time','internship']}
const job={id:'fixture',documentHash:'hash',title:'Backend Engineer',company:'Synthetic',description:'Required qualifications:\nBachelor degree required.\nNo professional experience required.\nPython and SQL required.',location:'Bengaluru, India',provider:'ashby',locationEligibility:'india',experienceLevel:'entry_level',employmentType:'full_time',providerMetadata:{location:{workplaceType:'onsite'}}}
test('matching weights are explicit heuristics and preference validation bounds all editable fields',()=>{
 assert.equal(Object.values(MATCH_WEIGHTS).reduce((a,b)=>a+b),100)
 assert.deepEqual(validateMatchPreferences(prefs),prefs)
 for(const p of [{owner:'other'},{workplaceTypes:['worldwide']},{targetRoles:Array(31).fill('Engineer')},{salary:{minimum:-1,currency:'INR',period:'year'}},{weights:{role:100}}])assert.throws(()=>validateMatchPreferences(p))
 assert.equal(validateMatchPreferences({salary:{minimum:600000,maximum:1200000,currency:'INR',period:'year'}}).salary.minimum,600000)
})
test('genuine zero-experience positive retains a high role/skill score without manufacturing candidate facts',()=>{
 const r=scoreMatch(job,profile,prefs,.85);assert.equal(r.eligibility,'compatible');assert.ok(r.score>=75);assert.equal(r.strong,true);assert.ok(r.matchingSkills.includes('Python'));assert.deepEqual(r.missingRequiredSkills,[])
})
test('one/two-year professional requirements cannot be overridden by perfect semantic similarity',()=>{
 for(const years of [1,2,5]){const r=scoreMatch({...job,description:'Required qualifications:\nMinimum '+years+' years of professional software experience required.'},profile,prefs,1);assert.equal(r.eligibility,'confirmed_conflict');assert.equal(r.strong,false);assert.ok(r.conflicts.some(c=>c.field==='professionalExperienceYears'))}
})
test('flexible tenure stays uncertain but cannot make an explicitly senior title fresher-compatible',()=>{
 const r=scoreMatch({...job,title:'Senior AI Engineer',description:'Required qualifications:\nWe are targeting 8+ years of overall software engineering experience; this is flexible for equivalent candidates.'},profile,prefs,1)
 assert.equal(r.eligibility,'confirmed_conflict');assert.equal(r.strong,false);assert.ok(r.conflicts.some(c=>c.field==='careerLevel'));assert.ok(!r.conflicts.some(c=>c.field==='professionalExperienceYears'))
})
test('graduation and same-scale academic conflicts remain distinct evidence-backed hard exclusions',()=>{
 const r=scoreMatch({...job,description:'Required qualifications:\n2027 graduates only.\nCGPA at least 8 out of 10 required.'},{confirmed:{...profile.confirmed,cgpa:{value:7,scale:10}}},prefs,1)
 assert.equal(r.eligibility,'confirmed_conflict');assert.ok(r.conflicts.some(c=>c.field==='graduationYear'));assert.ok(r.conflicts.some(c=>c.field==='cgpa'));assert.ok(r.conflicts.every(c=>c.evidence))
})
test('missing requirements and unknown grading scales remain uncertainty, without invented penalties',()=>{
 const r=scoreMatch({...job,description:'Build excellent products.'},profile,prefs,.8);assert.equal(r.eligibility,'needs_verification');assert.equal(r.components.skills,null);assert.equal(r.components.experience,null);assert.equal(r.strong,false)
 const g=scoreMatch({...job,description:'Required qualifications:\nCGPA at least 8 required.'},profile,prefs,.8);assert.ok(g.unknowns.some(c=>c.field==='cgpa'))
})
test('required missing skills need verification; preferred skills do not become mandatory conflicts',()=>{
 const r=scoreMatch({...job,description:'Required qualifications:\nPython and Kubernetes required.\nPreferred skills:\nDocker preferred.'},profile,prefs,.9)
 assert.ok(r.missingRequiredSkills.includes('Kubernetes'));assert.ok(!r.missingRequiredSkills.includes('Docker'));assert.ok(r.preferredSkills.includes('Docker'));assert.equal(r.eligibility,'needs_verification')
})
test('AI internship role relevance requires title evidence, not an incidental AI technology mention',()=>{
 const ai={targetRoles:['AI Engineer'],employmentTypes:['internship']}
 const good=scoreMatch({...job,title:'AI Engineering Intern',description:'Required qualifications:\nPython required. No professional experience required.',employmentType:'internship'},profile,ai,.8)
 const bad=scoreMatch({...job,title:'QA Intern',description:'Use AI tools in testing. No professional experience required.',employmentType:'internship'},profile,ai,1)
 assert.equal(good.components.role,1);assert.equal(bad.components.role,0);assert.equal(bad.strong,false)
})
test('India remote metadata survives review; hybrid is not treated as fully remote',()=>{
 const remote={...job,location:'Remote, India',locationEligibility:'india_remote',providerMetadata:{location:{workplaceType:'remote'}}}
 const r=scoreMatch(remote,profile,{workplaceTypes:['remote'],preferredLocations:['India']},.9);assert.equal(r.experience.workplaceType,'remote');assert.equal(r.components.location,1)
 const h=scoreMatch({...remote,location:'Bengaluru, India',locationEligibility:'india',providerMetadata:{location:{workplaceType:'hybrid'}}},profile,{workplaceTypes:['remote']},.9);assert.equal(h.components.location,0);assert.equal(h.experience.remote,false)
 const world=scoreMatch({...remote,location:'Remote',locationEligibility:'unknown'},profile,prefs,.9);assert.equal(world.eligibility,'needs_verification')
})
test('company/role exclusions cannot become strong shortlist recommendations',()=>{
 const r=scoreMatch(job,profile,{...prefs,excludedCompanies:['Synthetic']},1);assert.equal(r.excluded,true);assert.equal(r.strong,false)
})
test('index-dependent score is pending and cannot fabricate a zero or semantic match',()=>{
 const r=scoreMatch(job,profile,prefs,null);assert.equal(r.score,null);assert.equal(r.semanticPending,true);assert.equal(r.components.semantic,null);assert.equal(r.strong,false)
})
test('version hashes invalidate changed facts/preferences/resume but remain stable for identical content',()=>{
 assert.equal(versionHash(profile),versionHash(profile));assert.notEqual(versionHash(profile),versionHash({confirmed:{...profile.confirmed,graduationYear:2027}}));assert.ok(MATCH_ALGORITHM);assert.ok(matchSkills('Express MongoDB RAG LLM').includes('MongoDB'))
})
test('cosine uses actual finite 384-dimensional vectors and rejects invalid data',()=>{
 const a=[1,...Array(383).fill(0)];assert.equal(cosine(a,a),1);assert.equal(cosine(a,a.map(v=>-v)),-1);assert.throws(()=>cosine([1],[1]));assert.throws(()=>cosine(a,a.map(()=>NaN)))
})
