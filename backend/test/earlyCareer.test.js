import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {greenhouseBoards,validateGreenhouseBoards} from '../src/config/greenhouse.js'
import {classifyExperience,classifyLocation,classifyRole,normalizeJob} from '../src/utils/jobDocument.js'
import {reviewExperience} from '../src/utils/jobClassification.js'
import {reviewEligibility,eligible} from '../src/services/jobEligibility.js'
import {createGreenhouse} from '../src/services/greenhouse.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {researchGreenhouse} from '../src/scripts/researchGreenhouse.js'
const raw=(id,extra={})=>({id,title:'Software Engineer I',content:'Required qualifications\n0–2 years of software development experience.',location:{name:'Bengaluru, India'},absolute_url:'https://example.invalid/'+id,...extra})

test('verified catalog is unique, bounded and profiles preserve the original default watchlist',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../src/config/greenhouseBoards.json',import.meta.url),'utf8'))
 assert.ok(catalog.length>=50&&catalog.length<=100);validateGreenhouseBoards(catalog)
 assert.equal(greenhouseBoards({}).length,14);assert.ok(greenhouseBoards({GREENHOUSE_BOARD_PROFILE:'fresher'}).length>=7)
 assert.ok(greenhouseBoards({GREENHOUSE_BOARD_PROFILE:'early_career'}).length<=25)
 assert.equal(greenhouseBoards({GREENHOUSE_BOARDS:'cloudsek'}).length,1)
 for(const boards of [[...catalog,catalog[0]],[{...catalog[0],token:'https://private.invalid'}],[{...catalog[0],verifiedAt:'unverified'}]])assert.throws(()=>validateGreenhouseBoards(boards))
 for(const env of [{GREENHOUSE_BOARD_PROFILE:'all'},{GREENHOUSE_BOARDS:'cloudsek,cloudsek'},{GREENHOUSE_BOARDS:catalog.slice(0,26).map(b=>b.token).join(',')}])assert.throws(()=>greenhouseBoards(env))
})
test('read-only board research distinguishes invalid, unavailable and empty endpoints within its request budget',async()=>{
 const boards=greenhouseBoards({}).slice(0,4);let calls=0
 const result=await researchGreenhouse({boards,limit:4,request:async url=>{
  calls++;const index=boards.findIndex(b=>url.includes('/'+b.token+'/'))
  return index===0?new Response('',{status:404}):index===1?new Response('',{status:503}):Response.json({jobs:index===2?[]:[raw(1)]})
 }})
 assert.equal(calls,4);assert.equal(result.validBoards,2);assert.equal(result.emptyBoards,1)
 assert.equal(result.results[0].status,'invalid');assert.equal(result.results[1].status,'unavailable')
 await assert.rejects(researchGreenhouse({boards,limit:3,request:()=>assert.fail('Over-budget requests must not run')}))
})
test('early-career titles have positive evidence without assigning a numeric zero to missing experience',()=>{
 for(const title of ['Software Engineer I','SDE I','Associate Software Engineer','Junior Software Engineer']){
  assert.equal(classifyExperience(title),'junior');assert.equal(reviewExperience(title).minimumYears,null)
 }
 for(const title of ['Graduate Engineer Trainee','Entry-Level Developer'])assert.equal(classifyExperience(title),'entry_level')
 for(const title of ['Engineering Intern','Backend Developer Intern','Frontend Developer Intern','Full Stack Developer Intern','AI/ML Intern','DevOps Intern'])assert.equal(classifyExperience(title),'internship')
 assert.equal(classifyExperience('QA Engineer'),'unknown');assert.equal(classifyRole('QA Engineer'),'qa')
 assert.equal(classifyExperience('Software Engineer II'),'unknown');assert.equal(classifyExperience('SDE III'),'unknown')
 assert.equal(eligible({title:'Software Engineer I',description:'Python skills',location:'India'},{maxExperienceYears:0}),false)
})
test('ranges, word numbers and contextual experience are extracted conservatively',()=>{
 for(const [description,level,min,max] of [['0–1 years of experience','entry_level',0,1],['0 to 2 years of relevant experience','entry_level',0,2],['1—2 yrs of professional experience','junior',1,2],['Experience: 1-2 years','junior',1,2],['zero to two years of software development experience','entry_level',0,2],['3-5 years of experience','experienced',3,5],['7+ years experience','senior',7,null]]){
  const review=reviewExperience('Software Engineer',description);assert.equal(review.experience,level,description);assert.equal(review.minimumYears,min);assert.equal(review.maximumYears,max)
 }
 assert.equal(classifyExperience('Software Engineer','No previous professional experience is required.'),'entry_level')
 assert.equal(classifyExperience('Software Engineer','Fresh graduates are welcome.'),'entry_level')
 assert.equal(classifyExperience('Software Engineer','A degree and Python skills.'),'unknown')
})
test('preferred experience and project alternatives do not become mandatory professional tenure',()=>{
 const review=reviewExperience('Engineer','Required qualifications\n0–2 years of experience.\nPreferred\n5 years of professional experience.\nEquivalent academic projects or internships are accepted.')
 assert.equal(review.minimumYears,0);assert.equal(review.preferredYears,5);assert.equal(review.experience,'entry_level');assert.equal(review.projectOrInternshipAccepted,true)
 assert.equal(classifyExperience('Engineer','Preferred\n2 years of experience.'),'unknown')
 assert.equal(classifyExperience('Engineer','Required: 1 year of professional experience; 5 years of professional Java development experience preferred.'),'junior')
})
test('senior titles, conflicting requirements and mentoring never create false junior eligibility',()=>{
 assert.equal(classifyExperience('Senior Software Engineer','Mentor junior engineers. No experience required.'),'senior')
 assert.equal(classifyExperience('Software Engineer','Required: 6 years of experience. Mentor junior engineers with 1 year of experience.'),'senior')
 for(const title of ['Graduate Engineer','Software Engineer I','SDE I','Intern'])assert.equal(eligible({title,description:'Required: 5 years of professional experience.',location:'India'},{experienceLevel:'junior'}),false)
 assert.equal(classifyExperience('Engineer','We have 20 years of experience. Required\n1–2 years of experience.'),'junior')
 assert.equal(classifyExperience('Software Engineer','3+ years of professional Java development experience. 2+ years of hands-on experience with Kubernetes.'),'experienced')
 assert.equal(classifyExperience('Software Engineer','Five years of experience required.'),'senior')
 assert.equal(classifyExperience('Systems Engineer III','2–6 years of experience.'),'unknown')
})
test('India cities and explicit eligible-country lists remain separate from uncertain remote geography',()=>{
 for(const location of ['Coimbatore','Mysuru','Bengaluru, India; London, UK'])assert.equal(classifyLocation(location),'india')
 assert.equal(classifyLocation('Remote','This remote role is open to India applicants.'),'india_remote')
 assert.equal(classifyLocation('Remote worldwide','Eligible countries: US, India, Canada.'),'india_remote')
 for(const location of ['Remote worldwide','Remote APAC','Remote','Hybrid'])assert.equal(classifyLocation(location),'unknown')
})
test('explicit remote restrictions and India exclusions override global labels and optimistic metadata',()=>{
 for(const description of ['Remote worldwide except India.','India is not eligible.','We are not hiring in India.','Must be based in the United States.','Eligible countries: US, Canada, UK.'])assert.equal(classifyLocation('Remote worldwide',description),'other',description)
 assert.equal(classifyLocation('Remote - USA','We have customers in India.'),'other')
 assert.equal(classifyLocation('Remote India','Not available in India.'),'other')
 assert.equal(classifyLocation('Remote India','Must be based in the United States.'),'unknown')
 assert.equal(eligible({title:'Intern',location:'Remote worldwide',description:'Python skills',experienceLevel:'internship'},{locationEligibility:'india'}),false)
})
test('non-software AI, content and physical-engineering roles cannot inflate software yield',()=>{
 for(const title of ['AI Artist','Compliance Analyst - AI Governance','Content Developer','Data Center Engineer','Junior Electrical Engineer'])assert.equal(classifyRole(title,'Engineering'),'unknown')
 assert.equal(classifyRole('Engineer - Dev'),'software')
 const job=normalizeJob(raw(1),{name:'Fixture',token:'fixture'}),review=reviewEligibility(job)
 assert.equal(job.experienceLevel,review.experience);assert.equal(job.locationEligibility,review.geography)
  const conflicting=normalizeJob(raw(2,{title:'AI Researcher Intern',content:'2–3 years of professional experience required.'}),{name:'Fixture',token:'fixture'})
  assert.equal(conflicting.employmentType,'internship');assert.equal(conflicting.experienceLevel,'unknown')
})
test('expanded retrieval bounds full-body concurrency, isolates unavailable boards and discards irrelevant documents',async()=>{
 let active=0,peak=0,calls=0
 const provider=createGreenhouse({concurrency:2,request:async url=>{
  calls++;active++;peak=Math.max(peak,active)
  const token=new URL(url).pathname.split('/')[3]
  if(token==='missing'){active--;return new Response('',{status:404})}
  return new Response(new ReadableStream({async start(controller){await new Promise(r=>setTimeout(r,3));controller.enqueue(new TextEncoder().encode(JSON.stringify({jobs:[raw(1),raw(2,{title:'Accountant'})]})));active--;controller.close()}}),{headers:{'Content-Type':'application/json'}})
 }})
 const boards=Array.from({length:20},(_,i)=>({name:'Fixture '+i,token:i===5?'missing':'fixture'+i}))
 const result=await provider.retrieve(boards);assert.equal(calls,20);assert.equal(peak,2);assert.equal(active,0)
 assert.equal(result.filter(b=>b.status==='failed').length,1)
 for(const board of result.filter(b=>b.status!=='failed')){assert.equal(board.retrieved,2);assert.equal(board.validRecords,2);assert.equal(board.jobs.length,1)}
 await assert.rejects(provider.retrieve(Array(26).fill(boards[0])))
})
test('ingestion coverage reports actual India experience buckets and per-company yield without indexing inline',async()=>{
 const company={name:'Fixture',token:'fixture'},jobs=[normalizeJob(raw(1),company),normalizeJob(raw(2,{title:'DevOps Intern'}),company),normalizeJob(raw(3,{title:'Senior Software Engineer',content:'5 years of experience.'}),company),normalizeJob(raw(4,{location:{name:'Remote worldwide'},content:'Skills only.'}),company)]
 const service=createIngestionService({logger:{log(){}},boards:()=>[],retrieve:async()=>[{company:company.name,token:company.token,status:'success',retrieved:4,invalid:0,jobs}],store:{withOwner:async(owner,work)=>work({save:async()=> 'inserted',complete:async()=>{}})}})
 const result=await service.fetch('alice');assert.equal(result.coverage.relevantEngineering,4);assert.equal(result.coverage.unknownGeography,1);assert.equal(result.coverage.indiaExperience.entry_level,1);assert.equal(result.coverage.indiaExperience.internship,1);assert.equal(result.coverage.indiaExperience.senior,1);assert.deepEqual(result.companies[0].coverage,result.coverage)
})
