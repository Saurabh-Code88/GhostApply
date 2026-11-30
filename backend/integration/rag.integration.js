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
import { cachedEmbeddings } from './rag.inference.js'
if(process.argv[2]!=='--disposable-session03')throw new Error('Explicit disposable Session03 flag required')
const backend=fileURLToPath(new URL('../',import.meta.url)),databaseName='ghostapply_s03_'+Date.now()
const admin=new pg.Pool({connectionString:'postgresql://postgres@127.0.0.1:55440/ghostapply_s03'})
try {assert.equal((await admin.query('SELECT current_database() AS name')).rows[0].name,'ghostapply_s03');await admin.query(`CREATE DATABASE "${databaseName}"`)}finally{await admin.end()}
const url='postgresql://postgres@127.0.0.1:55440/'+databaseName,pool=new pg.Pool({connectionString:url}),checks=[]
let prisma,server
const config=ragConfig({}),alice='u_1700000000000_alice',bob='u_1700000000000_bob',logger={log(){},warn(){}}
const tokenizer={model_max_length:512,encode:(text,{add_special_tokens=true}={})=>Array(text.trim().split(/\s+/).length+(add_special_tokens?2:0)).fill(1)}
const vector=Array(384).fill(0);vector[0]=1
const mock={tokenizer:async()=>tokenizer,embed:async()=>vector,embedBatch:async texts=>texts.map(()=>vector)}
try {
  assert.equal(Number((await pool.query("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")).rows[0].count),0)
  const migration=name=>readFile(join(backend,'prisma/migrations',name,'migration.sql'),'utf8')
  for(const name of ['20241010100000_init','20261129000000_vector_columns','20261130000000_v3_job_ownership','20261130010000_greenhouse_documents'])await pool.query(await migration(name))
  for(const owner of [alice,bob])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,owner+'@example.invalid','offline-fixture'])
  const add=async(id,owner,source='greenhouse')=>pool.query(`INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat,embedding,embeddingstale) VALUES($1,$2,'Backend Engineer','Fixture','Build Python backend APIs with PostgreSQL.','https://example.invalid/'||$1,$3,now(),now(),$4::vector,false)`,[id,owner,source,JSON.stringify(vector)])
  await add('alice-job',alice);await add('bob-job',bob);await add('legacy-job',alice,'linkedin')
  await pool.query(`INSERT INTO resumes(id,userid,content,createdat,updatedat,embedding) VALUES('resume',$1,'Synthetic fixture',now(),now(),$2::vector)`,[alice,JSON.stringify(vector)])
  const before=(await pool.query('SELECT id,userid,description,embedding::text,updatedat FROM jobs ORDER BY id')).rows,resumes=(await pool.query('SELECT * FROM resumes')).rows
  const missing=createRagService({pool,config,embeddings:mock,logger})
  await assert.rejects(missing.status(alice),e=>e.code==='RAG_STORAGE_UNAVAILABLE')
  await pool.query(await migration('20261201000000_rag_document_chunks'))
  assert.deepEqual((await pool.query('SELECT id,userid,description,embedding::text,updatedat FROM jobs ORDER BY id')).rows,before)
  assert.deepEqual((await pool.query('SELECT * FROM resumes')).rows,resumes)
  checks.push('Additive migration preserves pre-existing source fields, job/resume vectors and timestamps; missing migration yields structured 503')
  const store=createRagStore(pool,config),service=createRagService({store,config,embeddings:mock,logger})
  assert.equal((await service.status(alice)).availableDocuments,1)
  assert.equal((await service.index(alice,{dryRun:true})).jobsSelected,1)
  assert.equal((await service.index(alice)).jobsSuccessfullyIndexed,1)
  assert.equal((await service.status(bob)).indexedDocuments,0)
  assert.equal((await service.index(alice)).embeddingsGenerated,0)
  const hit=(await service.retrieve(alice,'backend',{topK:1}))[0]
  assert.equal(hit.jobId,'alice-job');assert.equal(hit.applicationUrl,'https://example.invalid/alice-job');assert.equal(hit.similarity,1)
  assert.equal((await service.retrieve(bob,'backend')).length,0)
  await assert.rejects(service.retrieve(alice,'backend',{topK:21}),e=>e.status===400)
  checks.push('Synthetic unit-vector SQL integration: scoped indexing, dry-run, unchanged skip, exact cosine, original URL, top-K validation and cross-user exclusion')
  await pool.query("UPDATE jobs SET description='Changed full source without updating provider hash' WHERE id='alice-job'")
  assert.equal((await service.status(alice)).staleDocuments,1);assert.equal((await service.retrieve(alice,'backend')).length,0)
  assert.equal((await pool.query('SELECT count(*) FROM job_document_chunks')).rows[0].count,'1')
  const failing=createRagService({store,config,embeddings:{...mock,embedBatch:async()=>{throw new Error('Synthetic failure')}},logger})
  assert.equal((await failing.index(alice)).failedJobs,1)
  assert.equal((await pool.query('SELECT count(*) FROM job_document_chunks')).rows[0].count,'1')
  assert.equal((await service.index(alice)).jobsSuccessfullyIndexed,1)
  checks.push('Manual source edit invalidates chunks even without provider hash update; failed inference preserves old chunks; rerun resumes')
  await store.withOwner(alice,async session=>{
    const job=await session.load('alice-job'),old=(await session.reusable('alice-job'))[0]
    const chunk={chunkIndex:0,sectionLabel:null,content:old.content,contentHash:old.contenthash,tokenCount:10,embedding:vector}
    await pool.query("UPDATE jobs SET title='Changed during inference' WHERE id='alice-job'")
    assert.equal(await session.publish('alice-job',job.snapshot,[chunk]),false)
    assert.equal(await session.load('bob-job'),null)
    assert.equal(await session.publish('bob-job',job.snapshot,[chunk]),false)
  })
  assert.equal((await service.index(alice)).jobsSuccessfullyIndexed,1)
  await pool.query("UPDATE jobs SET embeddingstale=true WHERE id='alice-job'")
  const reused=await service.index(alice);assert.equal(reused.embeddingsGenerated,0);assert.equal(reused.embeddingsReused,1)
  const changedConfig=ragConfig({RAG_EMBEDDING_VERSION:'test-next'})
  assert.equal((await createRagStore(pool,changedConfig).status(alice)).pendingDocuments,1)
  const savedChunks=(await pool.query('SELECT * FROM job_document_chunks')).rows
  await assert.rejects(pool.query(`INSERT INTO job_document_chunks SELECT 'duplicate',jobid,chunkindex,sectionlabel,content,contenthash,documenthash,embeddingmodel,processingversion,tokencount,embedding,createdat FROM job_document_chunks LIMIT 1`),e=>e.code==='23505')
  await assert.rejects(pool.query(`INSERT INTO job_document_chunks SELECT 'orphan','missing-job',chunkindex,sectionlabel,content,contenthash,documenthash,embeddingmodel,processingversion,tokencount,embedding,createdat FROM job_document_chunks LIMIT 1`),e=>e.code==='23503')
  const zero=JSON.stringify(Array(384).fill(0))
  await assert.rejects(pool.query('UPDATE job_document_chunks SET embedding=$1::vector',[zero]),e=>e.code==='23514')
  checks.push('Database constraints reject duplicate parent ordinals, orphan chunks and zero/non-normalized vectors')
  await store.withOwner(alice,async session=>{
    const job=await session.load('alice-job'),old=(await session.reusable('alice-job'))[0]
    await assert.rejects(session.publish('alice-job',job.snapshot,[{chunkIndex:0,content:old.content,contentHash:old.contenthash,tokenCount:0,embedding:vector}]),e=>e.code==='23514')
  })
  assert.deepEqual((await pool.query('SELECT * FROM job_document_chunks')).rows,savedChunks)
  await pool.query("DELETE FROM job_document_chunks WHERE jobid='alice-job'")
  assert.equal((await service.status(alice)).pendingDocuments,1);assert.equal((await service.index(alice)).jobsSuccessfullyIndexed,1)
  checks.push('Concurrent-source and owner guards, stale-marker reuse, processing-version invalidation, transactional rollback and incomplete-manifest repair')
  let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r)
  const locked=store.withOwner(alice,async()=>{entered();await gate});await ready
  await assert.rejects(store.withOwner(alice,async()=>{}),e=>e.status===409);release();await locked
  checks.push('Independent connections enforce same-owner indexing lock and release it after completion')
  // Real inference, with all network calls forbidden, on disposable synthetic fixture descriptions.
  const network=globalThis.fetch;globalThis.fetch=()=>{throw new Error('Network forbidden')}
  try {
    const actualEmbeddings=cachedEmbeddings(config),real=createRagService({store,config,embeddings:actualEmbeddings,logger})
    assert.equal((await real.index(alice,{force:true})).jobsSuccessfullyIndexed,1)
    const results=await real.retrieve(alice,'Python backend PostgreSQL',{topK:2})
    assert.equal(results.length,1);assert.equal(results[0].jobId,'alice-job');assert.ok(Number.isFinite(results[0].similarity))
    const queryVector=await actualEmbeddings.embed('Python backend PostgreSQL')
    const direct=(await pool.query('SELECT 1-(embedding <=> $1::vector) AS similarity FROM job_document_chunks WHERE id=$2',[JSON.stringify(queryVector),results[0].chunkId])).rows[0].similarity
    assert.ok(Math.abs(direct-results[0].similarity)<1e-7)
    checks.push('Actual cached MiniLM q8 inference persisted 384-dimensional vectors and retrieved owner-scoped chunks using PostgreSQL cosine distance; zero network')
  } finally {globalThis.fetch=network}
  assert.deepEqual((await pool.query('SELECT * FROM resumes')).rows,resumes)
  assert.deepEqual((await pool.query('SELECT id,embedding::text FROM jobs ORDER BY id')).rows,before.map(({id,embedding})=>({id,embedding})))
  // Isolated CLI cwd/schema prevent Prisma from discovering the repository private .env.
  const scratch = await mkdtemp(join(tmpdir(),'ghostapply-s02-prisma-'))
  await symlink(join(backend,'node_modules'),join(scratch,'node_modules'),'junction')
  await writeFile(join(scratch,'package.json'),JSON.stringify({private:true,dependencies:{'@prisma/client':'*'}}))
  const schema = (await readFile(join(backend,'prisma/schema.prisma'),'utf8')).replace('provider = "prisma-client-js"','provider = "prisma-client-js"\n  output = "./client"').replace('env("DATABASE_URL")',JSON.stringify(url))
  await writeFile(join(scratch,'schema.prisma'),schema)
  const cli = join(backend,'node_modules/prisma/build/index.js')
  const environment = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: scratch, TMP: scratch, PRISMA_GENERATE_SKIP_AUTOINSTALL: '1', CHECKPOINT_DISABLE: '1' }
  for (const operation of ['validate','generate']) {
    const output=spawnSync(process.execPath,[cli,operation,'--schema',join(scratch,'schema.prisma')],{cwd:scratch,env:environment,encoding:'utf8',timeout:60000})
    if (output.status!==0) throw new Error('Isolated Prisma '+operation+' failed: '+output.stdout+' '+output.stderr)
  }
  const difference=spawnSync(process.execPath,[cli,'migrate','diff','--from-url',url,'--to-schema-datamodel',join(scratch,'schema.prisma'),'--exit-code'],{cwd:scratch,env:environment,encoding:'utf8',timeout:60000})
  if(difference.status!==0)throw new Error('Isolated migration/schema comparison failed: '+difference.stdout+' '+difference.stderr)
  checks.push('Prisma migration diff reports no difference between prepared migrations and schema')
  const generated = await import(pathToFileURL(join(scratch,'client/index.js')))
  prisma = new generated.PrismaClient({ datasources: { db: { url } } })

  const secret='offline-s03-fixture-secret-at-least-32-characters'
  const app=createApp({prisma,pool,env:{JWT_SECRET:secret},getDBHealth:async()=>({db:'up',vector:'ready'}),ragService:service})
  server=await new Promise(resolve=>{const http=app.listen(0,'127.0.0.1',()=>resolve(http))})
  const request=owner=>fetch(`http://127.0.0.1:${server.address().port}/api/rag/status`,{headers:owner?{Authorization:'Bearer '+accessToken(owner,secret)}:{}})
  assert.equal((await request()).status,401)
  const aliceStatus=await request(alice);assert.equal(aliceStatus.status,200);assert.equal((await aliceStatus.json()).indexedDocuments,1)
  assert.equal((await (await request(bob)).json()).indexedDocuments,0)
  await pool.query("UPDATE jobs SET userid=$1 WHERE id='alice-job'",[bob])
  assert.equal((await service.status(alice)).availableDocuments,0)
  assert.equal((await service.status(bob)).indexedDocuments,0)
  assert.equal((await service.retrieve(bob,'backend')).length,0)
  checks.push('Authenticated real HTTP status is accurate and owner scoped; ownership transfer invalidates old provenance and exposes no stale chunks')
  checks.push('Prisma validate, isolated client generation and migration/schema diff pass with all five migrations')
  const report={checkedAt:new Date().toISOString(),node:process.version,postgres:(await pool.query('SHOW server_version')).rows[0].server_version,pgvector:(await pool.query("SELECT extversion FROM pg_extension WHERE extname='vector'")).rows[0].extversion,checks}
  if(process.argv[3]==='--record')await writeFile(join(backend,'../docs/SESSION_03_DB_VERIFICATION.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report,null,2))
}finally{if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await prisma?.$disconnect();await pool.end()}
