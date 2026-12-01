// Opt-in synthetic fixture DB only. Existing database credentials locate the local server;
// all writes target a newly created database, never ghostapply. No provider/model calls.
import assert from 'node:assert/strict'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
import {createGreenhouse} from '../src/services/greenhouse.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {createRagService} from '../src/services/rag.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createCandidateProfileStore} from '../src/services/candidateProfile.js'
import {ragConfig} from '../src/config/rag.js'
if(process.argv[2]!=='--disposable-session06c')throw new Error('Use --disposable-session06c')
const env=dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8')),target=new URL(env.DATABASE_URL)
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'5433');assert.equal(target.pathname,'/ghostapply')
const name='ghostapply_s06c_'+Date.now();assert.match(name,/^ghostapply_s06c_\d+$/)
target.pathname='/postgres';const admin=new pg.Pool({connectionString:target.href})
try{await admin.query(`CREATE DATABASE "${name}"`)}finally{await admin.end()}
target.pathname='/'+name
const pool=new pg.Pool({connectionString:target.href,max:8,statement_timeout:10000}),config=ragConfig({}),logger={log(){},warn(){}}
const alice='u_1700000000000_s06calice',bob='u_1700000000000_s06cbob',vector=[1,...Array(383).fill(0)]
let calls=0,worker,serverFetch=globalThis.fetch
globalThis.fetch=()=>{throw new Error('External network forbidden')}
const embeddings={tokenizer:async()=>({encode:text=>text.split(/\s+/).map(()=>1)}),embed:async()=>vector,embedBatch:async texts=>{calls+=texts.length;return texts.map(()=>vector)}}
const checks=[],started=performance.now()
try{
 assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,name)
 const root=new URL('../prisma/migrations/',import.meta.url)
 for(const migration of (await readdir(root)).filter(n=>/^\d/.test(n)).sort())await pool.query(await readFile(new URL(migration+'/migration.sql',root),'utf8'))
 for(const owner of [alice,bob])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,owner+'@example.invalid','synthetic'])
 await pool.query("INSERT INTO resumes(id,userid,content,createdat,updatedat,embedding) VALUES('history-resume',$1,'Synthetic historical text',now(),now(),$2::vector)",[alice,JSON.stringify(vector)])
 const resumeBefore=(await pool.query('SELECT md5(to_jsonb(r)::text) AS hash FROM resumes r')).rows[0].hash
 const boards=Array.from({length:20},(_,i)=>({name:'Synthetic '+i,token:'fixture'+i}))
 let active=0,peak=0,requests=0,changed=false
 const provider=createGreenhouse({concurrency:2,request:async url=>{
  requests++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,2));active--
  const token=new URL(url).pathname.split('/')[3]
  if(token==='fixture19')return new Response('',{status:404})
  const raw=(id,title,location,content)=>({id,title,location:{name:location},content,absolute_url:`https://example.invalid/${token}/${id}`})
  return Response.json({jobs:[raw(1,'Software Engineer I','Bengaluru, India','Required qualifications\n0–2 years of software development experience. Python SQL.\nMinimum eligibility criteria\n2027 graduates only\nCGPA 8/10 and above'+(changed&&token==='fixture0'?' Preferred: Docker.':'')),raw(2,'DevOps Intern','Remote worldwide','Python projects and internship experience welcome.'),raw(3,'Junior Electrical Engineer','India','0–1 years of experience.'),raw(4,'Software Engineer','Remote - USA','1–2 years of experience.')]})
 }})
 const ingestion=createIngestionService({pool,boards:()=>boards,retrieve:provider.retrieve,logger}),service=createRagService({pool,config,embeddings,logger})
 const ingestionStarted=performance.now(),summary=await ingestion.fetch(alice),ingestionMs=performance.now()-ingestionStarted
 assert.equal(summary.companiesSucceeded,19);assert.equal(summary.companiesFailed,1);assert.equal(summary.newJobsInserted,38)
 assert.equal(summary.coverage.indiaExperience.entry_level,19);assert.equal(summary.coverage.unknownGeography,19);assert.equal(peak,2)
 checks.push('Twenty mocked boards with a partial 404 failure preserve 38 relevant documents and accurate India/unknown coverage at concurrency two')
 const attemptsBefore=(await pool.query('SELECT count(*)::int AS n FROM rag_index_attempts')).rows[0].n;assert.equal(attemptsBefore,0)
 worker=createAutomaticIndexer({pool,config,embeddings,logger,intervalMs:3600000});worker.start()
 for(let i=0;i<120&&(await service.status(alice)).pendingDocuments;i++){await worker.tick();await new Promise(r=>setTimeout(r,3))}
 assert.equal((await service.status(alice)).indexedDocuments,38);assert.equal((await service.status(bob)).indexedDocuments,0)
 const priorCalls=calls,repeat=await ingestion.fetch(alice)
 assert.equal(repeat.duplicatesSkipped,38);await worker.tick();assert.equal(calls,priorCalls)
 checks.push('Existing automatic indexer publishes all synthetic documents, remains owner scoped and does zero embedding work for unchanged refetch')
 const hybrid=createHybridRag({pool,config,embeddings,environment:{},getClient:()=>assert.fail('No Groq')})
 const result=await hybrid.search(alice,{query:'entry-level software jobs in India',limit:5})
 assert.ok(result.jobs.length>0);assert.ok(result.jobs.every(j=>j.eligibilityReview.geography==='india'&&j.eligibilityReview.minimumYears===0))
 checks.push('Hybrid retrieval accepts zero-to-two-year India evidence and excludes uncertain worldwide remote internships under strict India constraints')
 const profiles=createCandidateProfileStore(pool)
 await profiles.save(alice,{graduationYear:2026,cgpa:{value:7.5,scale:10},professionalExperienceYears:0,confirmedSkills:['Python']})
 assert.equal(await profiles.get(bob),null)
 assert.equal((await profiles.get(alice)).confirmed.graduationYear,2026)
 const personal=await hybrid.search(alice,{query:'entry-level software engineering jobs in India',useResume:true,limit:10})
 assert.ok(personal.jobs.length>0);assert.ok(personal.jobs.every(j=>j.candidateEligibility.status==='known_conflict'))
 for(const j of personal.jobs)for(const conflict of j.candidateEligibility.conflicts){assert.ok(conflict.sourceIds.length);assert.ok(conflict.sourceIds.every(id=>personal.sources.some(s=>s.sourceId===id&&s.jobId===j.jobId)))}
 assert.equal(personal.candidateSummary.hiddenByEligibility,0)
 assert.equal((await hybrid.search(alice,{query:'entry-level software engineering jobs in India'})).jobs[0].candidateEligibility,undefined)
 await profiles.save(alice,{graduationYear:2027,cgpa:{value:9,scale:10}})
 assert.ok((await hybrid.search(alice,{query:'entry-level software engineering jobs in India',useResume:true})).jobs.every(j=>j.candidateEligibility.conflicts.length===0))
 await profiles.save(alice,{})
 assert.deepEqual((await profiles.get(alice)).confirmed,{})
 checks.push('Additive candidate migration, owner-scoped profile replacement/clearing, confirmed cohort and same-scale CGPA conflicts with verified citations; non-personal search unchanged')
 changed=true;assert.equal((await ingestion.fetch(alice)).existingJobsUpdated,1)
 assert.equal((await service.status(alice)).staleDocuments,1);await worker.tick();assert.equal((await service.status(alice)).pendingDocuments,0)
 assert.equal((await pool.query('SELECT md5(to_jsonb(r)::text) AS hash FROM resumes r')).rows[0].hash,resumeBefore)
 checks.push('Changed source reindexes once with existing fingerprint/publication rules; historical resume text/vector bytes remain unchanged')
 await worker.close();worker=null
 const report={checkedAt:new Date().toISOString(),database:name,synthetic:true,checks,ingestionMs,totalDurationMs:performance.now()-started,mockedBoardRequests:requests,peakNetworkConcurrency:peak,documentsIndexed:38,embeddingChunksGenerated:calls,liveProviderCalls:0,liveGroqCalls:0,existingDatabaseWrites:0,disposableDatabaseRetained:true}
 await writeFile(new URL('../../docs/SESSION_06C_INTEGRATION.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
}finally{await worker?.close();await pool.end();globalThis.fetch=serverFetch}
