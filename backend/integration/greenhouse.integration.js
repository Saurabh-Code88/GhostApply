// Explicit opt-in integration test. NEVER uses DATABASE_URL or private .env files.
// Requires the separately created disposable container documented in SESSION_02.md.
import assert from 'node:assert/strict'
import { readFile, writeFile, symlink, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import pg from 'pg'
import { createIngestionStore } from '../src/db/ingestion.js'
import { normalizeJob } from '../src/utils/jobDocument.js'
import { createIngestionService } from '../src/services/ingestion.js'
import { createApp } from '../src/app.js'
import { accessToken } from '../src/services/auth.js'

if (process.argv[2] !== '--disposable-session02') throw new Error('Explicit --disposable-session02 is required; fixed isolated port/database only')
const backend = fileURLToPath(new URL('../', import.meta.url))
// Fresh database per run inside the disposable container. Never drop/reset any DB.
const databaseName = 'ghostapply_s02_' + Date.now()
const admin = new pg.Pool({ connectionString: 'postgresql://postgres@127.0.0.1:55439/ghostapply_s02', connectionTimeoutMillis: 3000 })
try {
  assert.equal((await admin.query('SELECT current_database() AS name')).rows[0].name, 'ghostapply_s02')
  await admin.query(`CREATE DATABASE "${databaseName}"`)
} finally { await admin.end() }
const url = 'postgresql://postgres@127.0.0.1:55439/' + databaseName
const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 3000, types: { getTypeParser: (oid, format) => oid === 1114 ? value => new Date(value.replace(' ', 'T') + 'Z') : pg.types.getTypeParser(oid, format) } })
const checks = []
let prisma, server
try {
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name, databaseName)
  assert.equal(Number((await pool.query("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")).rows[0].count), 0, 'Refuse an already populated database')
  const migration = name => readFile(join(backend, 'prisma/migrations', name, 'migration.sql'), 'utf8')
  await pool.query(await migration('20241010100000_init'))
  await pool.query(await migration('20261129000000_vector_columns'))
  const vector = '[' + Array(384).fill(0.25).join(',') + ']'
  const alice = 'u_1700000000000_alice', bob = 'u_1700000000000_bob'
  for (const owner of [alice,bob]) await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())', [owner, owner+'@example.invalid', 'offline-not-a-login-hash'])
  await pool.query(`INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat,embedding) VALUES('legacy-job',$1,'Legacy software role','Legacy','Original complete text','https://example.invalid/legacy','linkedin','2020-01-01',now(),$2::vector)`, [alice,vector])
  await pool.query(`INSERT INTO resumes(id,userid,content,createdat,updatedat,embedding) VALUES('legacy-resume',$1,'Offline resume text',now(),now(),$2::vector)`, [alice,vector])
  await pool.query(`INSERT INTO outreach_logs(id,jobid,message,createdat) VALUES('legacy-log','legacy-job','Offline historical message',now())`)
  await pool.query(`INSERT INTO jobs(id,title,company,description,url,source,createdat,updatedat) VALUES('unowned-job','Unowned legacy','Legacy','Legacy unowned record','https://example.invalid/unowned','linkedin',now(),now())`)
  const beforeJobs = (await pool.query('SELECT * FROM jobs ORDER BY id')).rows
  const beforeResumes = (await pool.query('SELECT * FROM resumes ORDER BY id')).rows
  await pool.query(await migration('20261130000000_v3_job_ownership'))
  for (const row of (await pool.query('SELECT * FROM jobs ORDER BY id')).rows) for (const key of Object.keys(beforeJobs.find(old=>old.id===row.id))) assert.deepEqual(row[key], beforeJobs.find(old=>old.id===row.id)[key])
  assert.deepEqual((await pool.query('SELECT * FROM resumes ORDER BY id')).rows, beforeResumes)
  checks.push('Session01 migration preserves representative jobs, IDs, resume content and vector bytes')
  await pool.query(await migration('20261130010000_greenhouse_documents'))
  for (const row of (await pool.query('SELECT * FROM jobs WHERE id=\'legacy-job\'')).rows) for (const key of Object.keys(beforeJobs[0])) assert.deepEqual(row[key], beforeJobs[0][key])
  assert.deepEqual((await pool.query('SELECT * FROM resumes ORDER BY id')).rows, beforeResumes)
  assert.equal((await pool.query('SELECT count(*) FROM outreach_logs')).rows[0].count, '1')
  await pool.query(`INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat) SELECT 'bob-legacy-url',$1,title,company,description,url,source,createdat,updatedat FROM jobs WHERE id='legacy-job'`,[bob])
  await assert.rejects(pool.query(`INSERT INTO jobs(id,userid,title,company,description,url,source,createdat,updatedat) SELECT 'duplicate-owned',userid,title,company,description,url,source,createdat,updatedat FROM jobs WHERE id='bob-legacy-url'`),error=>error.code==='23505')
  await assert.rejects(pool.query(`INSERT INTO jobs(id,title,company,description,url,source,createdat,updatedat) SELECT 'duplicate-unowned',title,company,description,url,source,createdat,updatedat FROM jobs WHERE id='unowned-job'`),error=>error.code==='23505')
  checks.push('Composite URL index permits separate owners and rejects same-owner duplicates; partial index preserves NULL-owner uniqueness')
  checks.push('Session02 additive migration preserves all legacy values and outreach history')
  const company = { name: 'Offline integration company', token: 'offline' }
  const normalize = content => normalizeJob({ id: 123, title: 'Backend Engineer', location: { name: 'India' }, content, absolute_url: 'https://example.invalid/123', updated_at: '2026-11-30T00:00:00Z' }, company)
  const job = normalize('<p>Build software</p>'), store = createIngestionStore(pool), first = new Date('2020-01-02T00:00:00Z')
  assert.equal(await store.withOwner(alice, db => db.save(job,first)), 'inserted')
  assert.equal(await store.withOwner(alice, db => db.save(job,new Date())), 'duplicate')
  assert.equal(await store.withOwner(bob, db => db.save(job,new Date())), 'inserted')
  const saved = (await pool.query("SELECT * FROM jobs WHERE userid=$1 AND providerjobid='123'", [alice])).rows[0]
  assert.equal(saved.createdat.toISOString(), first.toISOString())
  await pool.query('UPDATE jobs SET embedding=$1::vector, embeddingstale=false WHERE id=$2 AND userid=$3', [vector,saved.id,alice])
  assert.equal(await store.withOwner(alice, db => db.save(job,new Date())), 'duplicate')
  assert.equal((await pool.query('SELECT embeddingstale FROM jobs WHERE id=$1',[saved.id])).rows[0].embeddingstale,false)
  assert.equal(await store.withOwner(alice, db => db.save(normalize('<h2>Changed requirements</h2><p>Full revised software role</p>'),new Date())), 'updated')
  const revised = (await pool.query('SELECT * FROM jobs WHERE id=$1',[saved.id])).rows[0]
  assert.equal(revised.embeddingstale,true); assert.equal(revised.embedding,vector); assert.equal(revised.createdat.toISOString(),first.toISOString()); assert.equal(revised.id,saved.id)
  assert.equal((await pool.query('SELECT count(*) FROM jobs WHERE providerjobid=$1',['123'])).rows[0].count,'2')
  assert.equal((await pool.query('SELECT * FROM resumes')).rows[0].embedding,vector)
  checks.push('Real pgvector persistence: owner-scoped dedup, cross-user same URL, stable ID/discovery and unchanged vectors with explicit stale marker')
  let release, entered
  const gate = new Promise(resolve => { release=resolve }), ready = new Promise(resolve => { entered=resolve })
  const firstLock = store.withOwner(alice, async () => { entered(); await gate })
  await ready
  await assert.rejects(createIngestionStore(pool).withOwner(alice, () => {}), error => error.status===409)
  release(); await firstLock
  checks.push('Independent service/database connection rejects overlapping same-owner fetch')

  await pool.query(await migration('20261201000000_rag_document_chunks'))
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
  assert.equal(await prisma.job.count({where:{userId:alice}}),2)
  assert.equal((await prisma.job.findMany({where:{userId:alice,source:'greenhouse'},select:{providerJobId:true,embeddingStale:true}}))[0].providerJobId,'123')
  await store.withOwner(alice, db => db.complete(new Date('2026-11-30T10:00:00Z')))
  const secret='offline-integration-secret-at-least-32-bytes'
  const app=createApp({prisma,pool,env:{JWT_SECRET:secret},getDBHealth:async()=>({db:'up',vector:'ready'}),ingestion:createIngestionService({pool,boards:()=>[company],logger:{log(){}},retrieve:async()=>[{company:company.name,token:company.token,status:'success',retrieved:1,invalid:0,jobs:[normalizeJob({id:124,title:'Junior Software Engineer',location:{name:'India'},content:'<p>Offline full HTTP flow</p>',absolute_url:'https://example.invalid/124'},company)]}]})})
  server=await new Promise(resolve=>{const http=app.listen(0,'127.0.0.1',()=>resolve(http))})
  const request=path=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{headers:{Authorization:`Bearer ${accessToken(alice,secret)}`}})
  const list=await request('/api/jobs?source=greenhouse&roleCategory=backend');assert.equal(list.status,200);const data=await list.json();assert.equal(data.total,1);assert.equal(data.jobs[0].id,saved.id)
  const stats=await request('/api/jobs/stats');assert.equal(stats.status,200);const counts=await stats.json();assert.equal(counts.total,1);assert.equal(counts.companies,1);assert.equal(counts.lastSuccessfulFetchAt,'2026-11-30T10:00:00.000Z')
  for(let attempt=0;attempt<2;attempt++) {
    const fetched=await fetch(`http://127.0.0.1:${server.address().port}/api/jobs/fetch`,{method:'POST',headers:{Authorization:`Bearer ${accessToken(alice,secret)}`}})
    assert.equal(fetched.status,200);const outcome=(await fetched.json()).summary
    assert.equal(outcome.newJobsInserted,attempt===0?1:0);assert.equal(outcome.duplicatesSkipped,attempt===0?0:1)
  }
  assert.equal((await (await request('/api/jobs?source=greenhouse')).json()).total,2)
  checks.push('Real HTTP fetch/store/refresh path works without AI, using an offline provider fixture and real DB')
  checks.push('Node24 Prisma schema validation/generation/native query and real authenticated listing/statistics pass')
  const report = JSON.stringify({checkedAt: new Date().toISOString(), node:process.version,prisma:generated.Prisma.prismaVersion.client,postgres:(await pool.query('SHOW server_version')).rows[0].server_version,pgvector:(await pool.query("SELECT extversion FROM pg_extension WHERE extname='vector'")).rows[0].extversion,checks},null,2)
  if(process.argv[3] === '--record')await writeFile(join(backend,'../docs/SESSION_02_DB_VERIFICATION.json'),report+'\n')
  console.log(report)
} finally {
  if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
  await prisma?.$disconnect();await pool.end()
}
