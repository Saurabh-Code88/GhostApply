// Opt-in disposable database only. Never reads .env or DATABASE_URL.
import assert from 'node:assert/strict'
import { readFile, writeFile, symlink, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import pg from 'pg'
import { ragConfig } from '../src/config/rag.js'
import { createRagStore } from '../src/db/rag.js'
import { createRagService } from '../src/services/rag.js'
import { createApp } from '../src/app.js'
import { accessToken } from '../src/services/auth.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {understandQuery} from '../src/services/queryIntent.js'
import { cachedEmbeddings } from './rag.inference.js'
if(process.argv[2]!=='--disposable-session04')throw new Error('Explicit disposable Session04 flag required')
const backend=fileURLToPath(new URL('../',import.meta.url)),databaseName='ghostapply_s04_'+Date.now()
const admin=new pg.Pool({connectionString:'postgresql://postgres@127.0.0.1:55441/ghostapply_s04'})
try {assert.equal((await admin.query('SELECT current_database() AS name')).rows[0].name,'ghostapply_s04');await admin.query(`CREATE DATABASE "${databaseName}"`)}finally{await admin.end()}
const url='postgresql://postgres@127.0.0.1:55441/'+databaseName,pool=new pg.Pool({connectionString:url}),checks=[]

const config=ragConfig({}),alice='u_1700000000000_alice',bob='u_1700000000000_bob',logger={log(){},warn(){}}
const vector=[1,...Array(383).fill(0)],tokenizer={model_max_length:512,encode:(text,{add_special_tokens=true}={})=>Array(text.trim().split(/\s+/).length+(add_special_tokens?2:0)).fill(1)}
const embeddings={tokenizer:async()=>tokenizer,embed:async()=>vector,embedBatch:async texts=>texts.map(()=>vector)}
let server
try{
 assert.equal(Number((await pool.query("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")).rows[0].count),0)
 for(const name of ['20241010100000_init','20261129000000_vector_columns','20261130000000_v3_job_ownership','20261130010000_greenhouse_documents','20261201000000_rag_document_chunks'])await pool.query(await readFile(join(backend,'prisma/migrations',name,'migration.sql'),'utf8'))
 for(const owner of [alice,bob])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,owner+'@example.invalid','offline-fixture'])
 const add=async(id,owner,title,description,location='Bangalore, India')=>pool.query(`INSERT INTO jobs(id,userid,title,company,description,location,url,source,createdat,updatedat,embeddingstale,lastfetchedat) VALUES($1,$2,$3,'Fixture',$4,$5,'https://example.invalid/'||$1,'greenhouse',now(),now(),true,now())`,[id,owner,title,description,location])
 await add('junior',alice,'Junior Backend Engineer','Required qualifications\n1 year of professional experience. Node.js PostgreSQL Python APIs.')
 await add('senior',alice,'Principal Backend Engineer','Required qualifications\n12 years of non-internship professional experience. Node.js PostgreSQL backend.')
 await add('intern',alice,'Software Engineering Intern','Python software engineering internship, no professional experience required.')
 await add('cpp',alice,'Systems Developer','Required skills\nC++ C# Node.js React.js PostgreSQL TypeScript.')
 await add('foreign',alice,'DevOps Engineer','Docker Kubernetes AWS.','U.S. (Remote)')
 await add('bob-private',bob,'Junior Backend Engineer','Required\n1 year of professional experience. Python PostgreSQL.')
 await pool.query("UPDATE jobs SET rolecategory='backend' WHERE id IN ('junior','senior','bob-private')")
 const index=createRagService({pool,config,embeddings,logger})
 assert.equal((await index.index(alice)).jobsSuccessfullyIndexed,5);assert.equal((await index.index(bob)).jobsSuccessfullyIndexed,1)
 const store=createHybridStore(pool,config),service=createHybridRag({config,store,embeddings,getClient:async()=>{throw new Error('No live Groq permitted')},gate:async work=>work()})
 const junior=await service.search(alice,{query:'Junior backend Node.js PostgreSQL'})
 assert.equal(junior.jobs.length,1);assert.equal(junior.jobs[0].jobId,'junior')
 assert.equal((await service.ask(alice,{query:'fresher Python'})).jobs.length,0)
 const internship=await service.search(alice,{query:'Software engineering internships in India'})
 assert.deepEqual(internship.jobs.map(j=>j.jobId),['intern'])
 checks.push('Real SQL metadata-first eligibility excludes senior, foreign and cross-user jobs before ranking; empty entry-level search calls no Groq')
 const keyword=createHybridRag({config,store,embeddings:{embed:async()=>{throw new Error('model unavailable')}},gate:async work=>work()})
 for(const term of ['C++','C#','Node.js','React.js','PostgreSQL','TypeScript']){
  const result=await keyword.search(alice,{query:term,filters:{company:'Fixture'}})
  assert.equal(result.retrieval.mode,'keyword_only');assert.ok(result.jobs.some(j=>j.jobId==='cpp'));assert.ok(result.jobs.every(j=>j.similarity===null))
 }
 checks.push('Real PostgreSQL English FTS with punctuation folding finds C++, C#, Node.js, React.js, PostgreSQL and TypeScript; no fabricated semantic scores in keyword-only mode')
 const initial=await service.search(alice,{query:'Python'});assert.ok(initial.jobs.every(j=>j.jobId!=='bob-private'));assert.equal(new Set(initial.jobs.map(j=>j.jobId)).size,initial.jobs.length)
 await pool.query("UPDATE jobs SET description='Changed requirements' WHERE id='junior'")
 assert.ok(!(await service.search(alice,{query:'Python'})).jobs.some(j=>j.jobId==='junior'))
 assert.equal((await store.verify(alice,initial.sources)).some(s=>s.jobId==='junior'),false)
 checks.push('Actual source mutation excludes stale chunks and citation references; owner-scoped verification and job aggregation remain correct')
 await pool.query(`INSERT INTO resumes(id,userid,content,createdat,updatedat) VALUES('resume',$1,'Contact person@example.invalid. Built Python and PostgreSQL APIs for a project.',now(),now())`,[alice])
 const personalized=await service.search(alice,{query:'Python',useResume:true})
 assert.equal(personalized.resumeSummary.used,true);assert.ok(personalized.resumeSummary.skills.includes('Python'))
 await assert.rejects(service.search(bob,{query:'Python',useResume:true}),e=>e.code==='RESUME_NOT_FOUND')
 checks.push('Real resume read is owner scoped and optional; no legacy resume embedding is required or overwritten')

 let providerCalls=0
 const fakeClient={chat:{completions:{create:async request=>{
  providerCalls++;const payload=JSON.parse(request.messages[1].content),job=payload.untrustedJobs.find(j=>j.chunks.some(c=>c.text.includes('TypeScript'))),source=job.chunks.find(c=>c.text.includes('TypeScript')).sourceId
  return {choices:[{finish_reason:'stop',message:{content:JSON.stringify({answer:'The cited source lists TypeScript.',recommendations:[{jobId:job.jobId,explanation:'TypeScript is listed in the evidence.',sourceIds:[source]}],matchedSkills:[{skill:'TypeScript',sourceIds:[source]}],missingSkills:[],eligibilityConcerns:[],citations:[source],limitations:['Review the original employer requirements.']})}}]}
 }}}}
 const generated=await createHybridRag({config,store,embeddings,getClient:async()=>fakeClient,gate:async work=>work()}).ask(alice,{query:'TypeScript'})
 assert.equal(generated.generation.status,'generated');assert.equal(providerCalls,1);assert.equal(generated.generation.output.recommendations[0].jobId,'cpp')
 assert.ok(generated.sources.every(s=>s.retrievalSession===generated.retrieval.sessionId))
 const unsupported=await createHybridRag({config,store,embeddings,getClient:async()=>({chat:{completions:{create:async()=>({choices:[{message:{content:'{"answer":"invented","recommendations":[],"matchedSkills":[],"missingSkills":[],"eligibilityConcerns":[],"citations":["J99-C1"],"limitations":[]}'}}]})}}}),gate:async work=>work()}).ask(alice,{query:'TypeScript'})
 assert.equal(unsupported.generation.status,'invalid_output');assert.ok(unsupported.jobs.length>0)
 checks.push('Complete real-SQL retrieval/context -> MOCKED single Groq JSON response -> validated citations and fresh source recheck succeeds; unsupported citations degrade to real search results')
 // Mocked account/provider adapters; actual Express routes and actual DB retrieval. No real credentials.
 const secret='offline-session04-fixture-secret-at-least32bytes'
 const app=createApp({pool,prisma:{user:{findUnique:async({where})=>({id:where.id,email:'fixture@example.invalid'})}},env:{JWT_SECRET:secret},ragSearchService:service,getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const url=`http://127.0.0.1:${server.address().port}/api/rag/search`
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessToken(alice,secret)},body:JSON.stringify({query:'TypeScript'})})
 assert.equal(response.status,200);assert.ok((await response.json()).jobs.length>0)
 checks.push('Actual authenticated Express HTTP -> hybrid service -> PostgreSQL retrieval succeeds with fixture account, no model or provider network calls')
 const report={checkedAt:new Date().toISOString(),mode:'isolated disposable database; explicitly synthetic unit-vector embeddings and mocked auth/LLM adapters',postgres:(await pool.query('SHOW server_version')).rows[0].server_version,checks}
 if(process.argv[3]==='--record')await writeFile(join(backend,'../docs/SESSION_04_DB_VERIFICATION.json'),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report,null,2))
}finally{if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await pool.end()}
