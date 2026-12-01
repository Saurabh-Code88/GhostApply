// Synthetic data only. The existing database is accessed through a read-only pool.
import assert from 'node:assert/strict'
import {readFile,writeFile,readdir} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
import {ragConfig} from '../src/config/rag.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {createAutomaticIndexStore} from '../src/db/automaticIndex.js'
import {createRagStore} from '../src/db/rag.js'
import {createRagService} from '../src/services/rag.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {normalizeJob} from '../src/utils/jobDocument.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {cachedEmbeddings} from './rag.inference.js'
if(process.argv[2]!=='--disposable-session06')throw new Error('Use --disposable-session06')
const env=dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8'))
const target=new URL(env.DATABASE_URL)
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'5433');assert.equal(target.pathname,'/ghostapply')
const live=new pg.Pool({connectionString:target.href,options:'-c default_transaction_read_only=on -c statement_timeout=10000'})
const snapshot=async()=> (await live.query(`SELECT json_build_object(
 'jobs',(SELECT count(*) FROM jobs),'chunks',(SELECT count(*) FROM job_document_chunks),'resumes',(SELECT count(*) FROM resumes),
 'jobsHash',(SELECT md5(string_agg(md5(to_jsonb(j)::text),'' ORDER BY id)) FROM jobs j),
 'chunksHash',(SELECT md5(string_agg(md5(to_jsonb(c)::text),'' ORDER BY id)) FROM job_document_chunks c),
 'resumesHash',(SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM resumes r)) AS result`)).rows[0].result
const before=await snapshot(),databaseName='ghostapply_s06_'+Date.now()
target.pathname='/postgres'
const admin=new pg.Pool({connectionString:target.href})
await admin.query(`CREATE DATABASE "${databaseName}"`);await admin.end()
target.pathname='/'+databaseName
const pool=new pg.Pool({connectionString:target.href,max:8,statement_timeout:10000})
const config=ragConfig({}),logger={log(){},warn(){}},checks=[]
const alice='u_1700000000000_s06alice',bob='u_1700000000000_s06bob'
const vector=[1,...Array(383).fill(0)],tokenizer={model_max_length:512,encode:text=>text.split(/\s+/).map(()=>1)}
let inferenceCalls=0,fail=false,hold=null,release=null
const mock={tokenizer:async()=>tokenizer,embed:async()=>vector,embedBatch:async texts=>{inferenceCalls+=texts.length;if(hold){release();await hold}if(fail)throw Object.assign(new Error('Synthetic model unavailable'),{code:'RAG_MODEL_UNAVAILABLE'});return texts.map(()=>vector)}}
let worker
const workers=[]
const make=(embeddings=mock)=>{const w=createAutomaticIndexer({pool,config,embeddings,logger,intervalMs:3600000,cooldownMs:1});workers.push(w);return w}
const store=createRagStore(pool,config),queue=createAutomaticIndexStore(pool,config),service=createRagService({pool,config,embeddings:mock,logger})
const network=globalThis.fetch;globalThis.fetch=()=>{throw new Error('External network forbidden')}
try {
 const migrations=new URL('../prisma/migrations/',import.meta.url)
 for(const name of (await readdir(migrations)).filter(n=>/^\d/.test(n)).sort())await pool.query(await readFile(new URL(name+'/migration.sql',migrations),'utf8'))
 for(const owner of [alice,bob])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,owner+'@example.invalid','synthetic'])
 const company={name:'Synthetic',token:'synthetic'}
 let text='Build Python backend APIs with PostgreSQL. Required qualifications: Python and SQL. Remote India internship.'
 const retrieve=async()=>[{company:company.name,token:company.token,status:'success',retrieved:1,invalid:0,jobs:[normalizeJob({id:1001,title:'Software Engineering Intern',content:text,absolute_url:'https://example.invalid/job',location:{name:'Remote India'}},company)]}]
 const ingestion=createIngestionService({pool,retrieve,boards:()=>[company],logger})
 assert.equal((await ingestion.fetch(alice)).newJobsInserted,1)
 const recoveryStarted=performance.now()
 worker=make();worker.start()
 for(let i=0;i<100&&(await service.status(alice)).indexedDocuments===0;i++)await new Promise(r=>setTimeout(r,10))
 const startupRecoveryMs=performance.now()-recoveryStarted
 assert.equal((await service.status(alice)).indexedDocuments,1)
 const oldCalls=inferenceCalls
 assert.equal((await ingestion.fetch(alice)).duplicatesSkipped,1);worker.wake();await worker.tick()
 assert.equal(inferenceCalls,oldCalls)
 checks.push('Mocked ingestion becomes indexed automatically; unchanged fetch generates zero embeddings')
 await ingestion.fetch(bob)
 text+=' Preferred qualifications: distributed systems.'
 assert.equal((await ingestion.fetch(alice)).existingJobsUpdated,1)
 assert.equal((await service.status(alice)).staleDocuments,1)
 assert.equal((await service.retrieve(alice,'Python')).length,0)
 await worker.tick();await worker.tick()
 assert.equal((await service.status(alice)).indexedDocuments,1);assert.equal((await service.status(bob)).indexedDocuments,1)
 const hits=await service.retrieve(alice,'Python');assert.equal(hits.length,1)
 const bobJob=(await pool.query('SELECT id FROM jobs WHERE userid=$1',[bob])).rows[0].id
 assert.ok(hits.every(hit=>hit.jobId!==bobJob))
 checks.push('Changed source excludes old evidence before reindex; owner rotation and isolation hold')
 await worker.close()
 await pool.query("INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat,embeddingstale) VALUES('invalid',$1,'Invalid','Synthetic','   ','https://example.invalid/invalid','greenhouse',now(),now(),true)",[alice])
 worker=make();worker.start();await worker.tick()
 let status=await worker.status(alice,await service.status(alice))
 assert.equal(status.failedDocuments,1);assert.equal(status.indexingState,'partially_searchable')
 assert.equal(await queue.next(),null)
 await worker.close();worker=make();worker.start();await worker.tick()
 assert.equal((await worker.status(alice,await service.status(alice))).failedDocuments,1)
 checks.push('Invalid document failure persists across restart; no tight loop; partial coverage remains searchable')
 await pool.query("UPDATE jobs SET description='Fixed synthetic Python job.' WHERE id='invalid'")
 fail=true;await worker.tick()
 assert.equal((await queue.failures(alice)).cooling,1)
 assert.equal((await pool.query("SELECT attempts FROM rag_index_attempts WHERE jobid='invalid'")).rows[0].attempts,0)
 fail=false;await worker.close()
 await pool.query("UPDATE rag_index_attempts SET nextattemptat=now()-interval '1 second'")
 worker=make();worker.start();await worker.tick()
 assert.equal((await service.status(alice)).pendingDocuments,0)
 checks.push('Missing model cools down without consuming document budget; restart recovers pending work')
 await pool.query("UPDATE jobs SET description='Synthetic retry budget test.' WHERE id='invalid'")
 let retryJob
 await store.withOwner(alice,async session=>{retryJob=await session.load('invalid')})
 for(let i=0;i<6;i++)await queue.record(alice,{id:'invalid',snapshot:retryJob.snapshot,error:{code:'RAG_INFERENCE_FAILED'}})
 let attempt=(await pool.query("SELECT * FROM rag_index_attempts WHERE jobid='invalid'")).rows[0]
 assert.equal(attempt.attempts,6);assert.equal(attempt.failed,true);assert.equal(await queue.next(),null)
 await pool.query("UPDATE jobs SET description=description||' Fixed source.' WHERE id='invalid'")
 await store.withOwner(alice,async session=>{retryJob=await session.load('invalid')})
 await queue.record(alice,{id:'invalid',snapshot:retryJob.snapshot,error:{code:'RAG_INFERENCE_FAILED'}})
 attempt=(await pool.query("SELECT * FROM rag_index_attempts WHERE jobid='invalid'")).rows[0]
 assert.equal(attempt.attempts,1);assert.equal(attempt.failed,false)
 checks.push('Six document failures exhaust retry budget; changed fingerprint resets attempts and failed state')
 await pool.query("UPDATE jobs SET description=description||' Changed during inference.' WHERE id='invalid'")
 let begin
 const entered=new Promise(r=>{begin=r})
 hold=new Promise(r=>{release=begin;begin=r})
 const running=worker.tick();await entered
 const indexingStatus=await worker.status(alice,await service.status(alice));assert.equal(indexingStatus.indexingState,'indexing')
 const retrievalStarted=performance.now()
 const hybrid=createHybridRag({pool,config,embeddings:mock,environment:{},getClient:()=>assert.fail('No Groq')})
 const search=await hybrid.search(alice,{query:'Python',limit:5})
 const duringSearchMs=performance.now()-retrievalStarted
 assert.ok(search.jobs.length>0)
 await assert.rejects(service.index(bob),error=>error.code==='RAG_INDEX_IN_PROGRESS')
 await pool.query("UPDATE jobs SET description=description||' Newer content.' WHERE id='invalid'")
 begin();await running;hold=null
 assert.equal((await service.status(alice)).pendingDocuments,1)
 await worker.tick();assert.equal((await service.status(alice)).pendingDocuments,0)
 checks.push('Search remains available during inference; duplicate index rejected; source-change publication rejected')
 await worker.close()
 // Actual cached-only local model measurements on isolated synthetic jobs.
 for(let i=0;i<6;i++)await pool.query(`INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat,embeddingstale)
  VALUES($1,$2,'Python Backend Engineer','Synthetic',$3,$4,'greenhouse',now(),now(),true)`,['perf-'+i,bob,`Required qualifications\n\nPython PostgreSQL and backend APIs. Synthetic role ${i}.\n\nResponsibilities\n\nBuild and test reliable software.`, 'https://example.invalid/perf/'+i])
 const cached=cachedEmbeddings(config,{lowPriority:true}),samples=[],rss=[]
 const memoryTimer=setInterval(()=>rss.push(process.memoryUsage().rss),10)
 let measurement
 try {
  const cold=performance.now();await cached.tokenizer();const modelLoadMs=performance.now()-cold
  let enteredActual
  const inferenceEntered=new Promise(r=>{enteredActual=r})
  worker=make({...cached,embedBatch:async texts=>{const result=cached.embedBatch(texts);enteredActual();return result}});worker.start()
  const start=performance.now()
  const firstTurn=worker.tick();await inferenceEntered
  const actualHybrid=createHybridRag({pool,config,embeddings:cached.foreground,environment:{},getClient:()=>assert.fail('No Groq')})
  const actualRetrievalStarted=performance.now()
  const actualSearch=await actualHybrid.search(bob,{query:'Python PostgreSQL',limit:5})
  const cachedRetrievalDuringIndexingMs=performance.now()-actualRetrievalStarted
  assert.ok(actualSearch.jobs.length>0);assert.equal(actualSearch.retrieval.mode,'hybrid')
  await firstTurn;samples.push(performance.now()-start)
  for(let i=1;i<6;i++){const t=performance.now();await worker.tick();samples.push(performance.now()-t)}
  assert.equal((await service.status(bob)).pendingDocuments,0)
  const durationMs=performance.now()-start
  measurement={synthetic:true,documents:6,durationMs,documentsPerSecond:6000/durationMs,modelLoadMs,
    batchDurationsMs:samples,peakSampledRssMB:Math.max(process.memoryUsage().rss,...rss)/1048576,
    processMaxRssMB:process.resourceUsage().maxRSS/1024,mockedRetrievalDuringIndexingMs:duringSearchMs,cachedRetrievalDuringIndexingMs,mockedStartupRecoveryMs:startupRecoveryMs,model:'cached MiniLM q8',samplingMs:10}
 }finally{clearInterval(memoryTimer)}
 await worker.close()
 assert.deepEqual(await snapshot(),before)
 checks.push('All migrations tested in a new disposable database; existing job/chunk/resume counts and full-row hashes unchanged')
 const report={checkedAt:new Date().toISOString(),databaseName,checks,measurement,existingDatabaseBefore:before,existingDatabaseAfter:await snapshot(),liveProviderRequests:0,migrationAppliedToExistingDatabase:false,disposableDatabaseRetained:true}
 await writeFile(new URL('../../docs/SESSION_06A_VALIDATION.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report,null,2))
}finally{globalThis.fetch=network;await Promise.all(workers.map(w=>w.close()));await pool.end();await live.end()}
