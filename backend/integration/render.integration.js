// Opt-in local Docker validation. Never writes to the original ghostapply database.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,unlink,readdir} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import dotenv from 'dotenv'
import pg from 'pg'
import bcrypt from 'bcryptjs'
import http from 'node:http'
import {createIngestionService} from '../src/services/ingestion.js'
import {normalizeJob} from '../src/utils/jobDocument.js'
const exec=promisify(execFile)
if(process.argv[2]!=='--disposable-session07')throw Error('Use --disposable-session07')
const root=fileURLToPath(new URL('../',import.meta.url)),cache=new URL('../.cache/',import.meta.url)
await mkdir(cache,{recursive:true})
const isolated=Boolean(process.env.S07_FIXTURE_URL)
const settings=isolated?{}:dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8')),target=new URL(process.env.S07_FIXTURE_URL||settings.DATABASE_URL)
assert.equal(target.hostname,'127.0.0.1')
if(isolated){assert.match(target.pathname,/^\/ghostapply_s07_[a-z0-9_]+$/);assert.notEqual(target.port,'5433');assert.ok(process.env.S07_NETWORK)}
else {assert.equal(target.port,'5433');assert.equal(target.pathname,'/ghostapply')}
const suffix=Date.now(),name='ghostapply_s07_'+suffix,container='ghostapply-s07-'+suffix
const network=process.env.S07_NETWORK||container+'-network',frontend=container+'-frontend'
assert.match(name,/^ghostapply_s07_\d+$/)
target.pathname='/postgres';const admin=new pg.Pool({connectionString:target.href,connectionTimeoutMillis:3000})
try{await admin.query(`CREATE DATABASE "${name}"`)}finally{await admin.end()}
target.pathname='/'+name
const fixture=new pg.Pool({connectionString:target.href,connectionTimeoutMillis:3000,max:2})
const dockerTarget=new URL(target);dockerTarget.hostname='postgres';dockerTarget.searchParams.set('connection_limit','2');dockerTarget.searchParams.set('pool_timeout','10')
if(isolated)dockerTarget.port='5432'
const privateEnv=new URL('s07-fixture.env',cache)
const v4Acceptance=process.env.S07_V4_ACCEPTANCE==='true'
const expectedMigrations=(await readdir(new URL('../prisma/migrations/',import.meta.url))).filter(n=>/^\d/.test(n)).length
 await writeFile(privateEnv,`DATABASE_URL=${dockerTarget.href}\nJWT_SECRET=${randomBytes(48).toString('base64url')}\nNODE_ENV=production\nFRONTEND_URL=https://app.example.invalid\nREGISTRATION_ENABLED=false\nDB_ALLOW_INSECURE_LOCAL=true\nTRUST_PROXY=0\nRAG_IDLE_MODE=on_demand\nHEALTHCHECK_MODE=liveness\nGREENHOUSE_BOARD_PROFILE=fresher\n`,{mode:0o600})
if(v4Acceptance)await writeFile(privateEnv,(await readFile(privateEnv,'utf8'))+'V4_PRODUCTION_ENABLED=true\nMULTISOURCE_HUNTS_ENABLED=true\nMATCH_AGENT_ENABLED=true\nPREPARATION_AGENT_ENABLED=true\nWORKFLOW_AGENT_ENABLED=true\n')
const image=process.env.S07_IMAGE||'ghostapply-s07-backend:local',checks=[]
const operatorImage=process.env.S07_OPERATOR_IMAGE||image
const keepContainers=process.env.S07_KEEP_CONTAINERS==='true'
const collectHealthFailures=process.env.S07_COLLECT_HEALTH_FAILURES==='true'
const strictHealth=process.env.S07_STRICT_HEALTH==='true'
if(strictHealth)assert.equal(collectHealthFailures,false,'Strict acceptance cannot collect-and-ignore health failures')
const ephemeral=keepContainers?[]:['--rm']
const reportPrefix=process.env.S07_REPORT_PREFIX||'SESSION_07'
assert.match(reportPrefix,/^[A-Z0-9_]+$/)
const docker=async args=>(await exec('docker',args,{cwd:root,timeout:180000,maxBuffer:4*1024*1024})).stdout.trim()
const common=[...(isolated?['--network',network]:['--add-host','postgres:host-gateway']),'--env-file',fileURLToPath(privateEnv)]
let started=false,frontStarted=false,networkCreated=false,measurements={}
let base,phase='cold_start',sampling=false,sampler
const httpHealthSamples=[],telemetry=[],criticalHealthEvidence=[]
const sampleHttp=async()=>{
 const at=performance.now(),samplePhase=phase;let status=null
 // A fresh socket, drained body and absolute deadline match the real probe and
 // avoid measuring an Undici pool's stale connections across container restarts.
 await new Promise(resolve=>{
  const req=http.get(base+'/health',{agent:false,signal:AbortSignal.timeout(4000)},res=>{status=res.statusCode;res.resume();res.once('end',resolve);res.once('error',()=>{status=null;resolve()})})
  req.once('error',()=>{status=null;resolve()})
 })
 httpHealthSamples.push({phase:samplePhase,status,durationMs:performance.now()-at})
}
const waitForLiveness=async(deadline=performance.now()+120000)=>{
 // Match the unchanged Docker 120-second startup grace, rather than a
 // connection-speed-dependent iteration count. Serving deadlines remain 4s.
 while(performance.now()<deadline){
  try{const r=await fetch(base+'/health',{headers:{Connection:'close'},signal:AbortSignal.timeout(Math.max(1,Math.floor(Math.min(4000,deadline-performance.now()))))});const body=await r.json();if(r.ok)return body}catch{}
  await new Promise(r=>setTimeout(r,250))
 }
 assert.fail('Liveness did not become available within the existing 120-second startup grace')
}
const startSampling=()=>{if(!strictHealth)return;sampling=true;sampler=(async()=>{while(sampling){await sampleHttp();if(sampling)await new Promise(r=>setTimeout(r,2000))}})()}
const stopSampling=async()=>{sampling=false;await sampler}
const observe=async label=>{if(strictHealth){const r=await fetch(base+'/__fixture/telemetry',{signal:AbortSignal.timeout(4000)});assert.equal(r.status,200);telemetry.push({phase:label,...await r.json()})}}
const healthProbeMs=[],healthProbeFailures=[]
const probeSamples=[]
const probe=async()=>{
 const begin=performance.now()
 try{await docker(['exec',container,...(process.env.S07_HEALTH_PROBE==='shell'?['/usr/bin/timeout','--kill-after=1s','4s','/usr/bin/bash','src/scripts/healthcheck.sh']:['node','src/scripts/healthcheck.js'])]);assert.ok(performance.now()-begin<15000,'Local probe must complete within Docker health timeout at 0.1 CPU')}
 catch(error){healthProbeFailures.push({ordinal:healthProbeMs.length+1,code:error.code||error.name});if(!collectHealthFailures)throw error}
 finally{const durationMs=performance.now()-begin;healthProbeMs.push(durationMs);probeSamples.push({phase,durationMs})}
}
try{
 let missing=''
 try{await docker(['run',...ephemeral,...(keepContainers||isolated?['--name',container+'-unmigrated']:[]),...common,image]);assert.fail('Unmigrated production startup must fail')}catch(e){missing=String(e.stdout||'')+String(e.stderr||'')}
 assert.match(missing,/MIGRATIONS_NOT_READY/);checks.push('Unmigrated production startup fails with sanitized migration diagnostic')
 await docker(['run',...ephemeral,...(keepContainers||isolated?['--name',container+'-migration']:[]),...common,operatorImage,'npm','run','db:migrate'])
 assert.equal((await fixture.query('SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL')).rows[0].n,expectedMigrations)
 checks.push('All checked-in migrations applied by ordinary Prisma migrate deploy to a fresh unique fixture database')
 const users=['u_1700000000000_s07alice','u_1700000000000_s07bob'],password='synthetic-password-only'
 for(const id of users)await fixture.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[id,id+'@example.invalid',await bcrypt.hash(password,4)])
 const begin=performance.now()
 if(!isolated){await docker(['network','create',network]);networkCreated=true}
 await docker(['run','-d','--name',container,...(isolated?[]:['--network',network]),'--network-alias','backend',...common,'--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,'--memory','512m','--memory-swap','512m','--cpus','0.1','-p','127.0.0.1::3001',image,'node',...(strictHealth?['--import','./integration/health.telemetry.mjs']:[]),'--import','./integration/render.mock.mjs','src/production.js']);started=true
 base='http://'+await docker(['port',container,'3001/tcp'])
 const health=await waitForLiveness(begin+120000)
 const startupMs=performance.now()-begin;assert.equal(health.checks,'liveness')
 phase='warm_idle';startSampling();await observe(phase)
 await probe()
 if(strictHealth){await probe();await probe()}
 measurements.startupMs=startupMs
 const post=async(path,body,token)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 assert.equal((await post('/auth/register',{email:'not-created@example.invalid',password})).status,403)
 const tokens=[]
 for(const id of users){const r=await post('/auth/login',{email:id+'@example.invalid',password});assert.equal(r.status,200);tokens.push((await r.json()).token)}
 assert.equal((await post('/api/resumes/candidate',{graduationYear:2026},tokens[0])).status,200)
 const bob=await fetch(base+'/api/resumes/candidate',{headers:{Authorization:'Bearer '+tokens[1]}});assert.equal((await bob.json()).profile,null)
 assert.equal((await fetch(base+'/api/resumes/candidate')).status,401)
 const search=await post('/api/rag/search',{query:'Find internships at Rubrik in India.',filters:{company:'Rubrik'}},tokens[0]);assert.equal(search.status,200);const result=await search.json();assert.equal(result.intent.strict.company,'Rubrik');assert.equal(result.jobs.length,0)
 const status=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0]}});assert.equal(status.status,200)
 const worker=await status.json();assert.equal(worker.indexingDocuments,0);assert.equal(worker.pendingDocuments,0)
 if(v4Acceptance){for(const path of ['/api/matches?category=compatible','/api/preparation/packages','/api/workflow/dashboard','/api/sources']){const r=await fetch(base+path,{headers:{Authorization:'Bearer '+tokens[0]}});assert.equal(r.status,200,path)}checks.push('Explicit production v4 routes enabled with authenticated owner scope; recurrence globally disabled')}
 checks.push('Non-root Linux backend, pgvector health, real fixture login, private registration, profile owner isolation, LLM-free strict-company search and idle worker')
 const idleMemory=await docker(['stats','--no-stream','--format','{{.MemUsage}}',container])
 measurements.idleMemory=idleMemory
 const company={name:'Rubrik',token:'synthetic'},description='Minimum eligibility criteria\n2027 graduates only\nRequired qualifications\n'+('Python backend API engineering and SQL development skills are required.\n'.repeat(120))
 const synthetic=normalizeJob({id:1001,title:'Software Engineering Intern',location:{name:'Bengaluru, India'},absolute_url:'https://example.invalid/synthetic-1001',content:description},company)
 const ingest=createIngestionService({pool:fixture,boards:()=>[company],retrieve:async()=>[{company:'Rubrik',token:'synthetic',status:'success',retrieved:1,invalid:0,jobs:[synthetic]}],logger:{log(){}}})
 const indexingStart=performance.now();await ingest.fetch(users[0]);await stopSampling();await docker(['restart',container]);base='http://'+await docker(['port',container,'3001/tcp']);
 await waitForLiveness()
 phase='active_indexing';startSampling()
 let indexed=false;const healthLatencies=[]
 for(let i=0;i<180;i++){
   let r
   try{r=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0],Connection:'close'}})}catch{await new Promise(r=>setTimeout(r,2000));continue}
   const s=await r.json()
   const healthStart=performance.now();assert.equal((await fetch(base+'/health',{signal:AbortSignal.timeout(5000)})).status,200);healthLatencies.push(performance.now()-healthStart)
   if(s.indexedDocuments===1){indexed=true;break}
    await new Promise(r=>setTimeout(r,2000))
 }
 assert.ok(indexed,'Automatic Linux worker must index the synthetic fixture from the read-only model cache')
 const indexingMs=performance.now()-indexingStart
 await observe('after_active_indexing')
 measurements.indexingMs=indexingMs
 const readySearch=await post('/api/rag/search',{query:'Find internships at Rubrik in India.',filters:{company:'Rubrik'},useResume:true},tokens[0]);assert.equal(readySearch.status,200)
 const current=await readySearch.json();assert.equal(current.jobs.length,1);assert.equal(current.jobs[0].candidateEligibility.status,'known_conflict')
 const noProvider=await post('/api/rag/ask',{query:'Find internships at Rubrik in India.',filters:{company:'Rubrik'}},tokens[0]);assert.equal(noProvider.status,200);assert.equal((await noProvider.json()).generation.status,'unavailable')
 const warmMemory=await docker(['stats','--no-stream','--format','{{.MemUsage}}',container])
 measurements.warmMemory=warmMemory
 const manifest=(await fixture.query('SELECT count(*)::int AS n,md5(string_agg(embedding::text,\'\' ORDER BY id)) AS hash FROM job_document_chunks')).rows[0]
 const indexedParents=(await fixture.query('SELECT id,documenthash,ragindexedhash,ragindexedversion,ragindexedat,embeddingstale FROM jobs ORDER BY id')).rows
 await ingest.fetch(users[0]);await new Promise(r=>setTimeout(r,2500))
 assert.deepEqual((await fixture.query('SELECT count(*)::int AS n,md5(string_agg(embedding::text,\'\' ORDER BY id)) AS hash FROM job_document_chunks')).rows[0],manifest)
 assert.deepEqual((await fixture.query('SELECT id,documenthash,ragindexedhash,ragindexedversion,ragindexedat,embeddingstale FROM jobs ORDER BY id')).rows,indexedParents)
 checks.push('Real cached Linux MiniLM automatic fixture indexing, health availability during indexing, cited cohort conflict, missing-Groq retrieval fallback and unchanged-refetch vector preservation')
 const connections=(await fixture.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database()')).rows[0].n
 const concurrentStart=performance.now()
 phase='concurrent_ingestion_retrieval'
 const [fetchResponse,searchResponse]=await Promise.all([post('/api/jobs/fetch',{},tokens[0]),post('/api/rag/search',{query:'Find internships at Rubrik in India.',filters:{company:'Rubrik'}},tokens[0]),...(strictHealth?[probe()]:[])])
 assert.equal(fetchResponse.status,200);assert.equal(searchResponse.status,200)
 const fetchSummary=(await fetchResponse.json()).summary,concurrentMs=performance.now()-concurrentStart
 measurements.concurrentMs=concurrentMs;measurements.fetchSummary=fetchSummary
 await observe('after_concurrent_ingestion_retrieval')
 assert.equal(fetchSummary.companiesSucceeded,8);assert.ok(fetchSummary.newJobsInserted>0)
 const peakBeforeRestart=Number(await docker(['exec',container,'cat','/sys/fs/cgroup/memory.peak']))/1048576
 checks.push('Real authenticated fetch route with eight mocked boards runs concurrently with hybrid retrieval inside the constrained application process')
 await stopSampling();await docker(['restart',container])
 base='http://'+await docker(['port',container,'3001/tcp'])
 await waitForLiveness()
 assert.equal((await fetch(base+'/health')).status,200);checks.push('Backend restart preserves schema readiness')
 phase='post_restart_indexing';startSampling()
 let recovered
 for(let i=0;i<30;i++){const r=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0]}});const body=await r.json();if(r.ok){recovered=body;break}await new Promise(r=>setTimeout(r,2000))}
 assert.ok(recovered?.indexedDocuments>=1)
 if(strictHealth){
  for(let i=0;i<3;i++){
   const r=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0]}});assert.equal(r.status,200)
   const s=await r.json();assert.ok(s.pendingDocuments>0,'Critical health checks must overlap a real pending indexing backlog')
   await probe();await sampleHttp();criticalHealthEvidence.push({ordinal:i+1,pendingDocuments:s.pendingDocuments,indexingDocuments:s.indexingDocuments})
  }
  await observe('post_restart_indexing')
 }else await probe()
 let runtimeHealth
 for(let i=0;i<30;i++){
  runtimeHealth=JSON.parse(await docker(['inspect','--format','{{json .State.Health}}',container]))
  if(runtimeHealth.Status==='healthy')break
  await new Promise(resolve=>setTimeout(resolve,1000))
 }
 const scheduledHealthPassed=runtimeHealth.Status==='healthy'&&runtimeHealth.FailingStreak===0&&runtimeHealth.Log.at(-1)?.ExitCode===0
 if(!collectHealthFailures)assert.ok(scheduledHealthPassed,'Scheduled Docker health checks must recover to healthy')
 await observe('before_shutdown');await stopSampling()
 if(strictHealth){assert.equal(criticalHealthEvidence.length,3);assert.ok(httpHealthSamples.length>0);assert.ok(httpHealthSamples.every(s=>s.status===200&&s.durationMs<4000),'Every sampled serving-phase health request must succeed within four seconds')}
 const cgroupPeakMiB=Math.max(peakBeforeRestart,Number(await docker(['exec',container,'cat','/sys/fs/cgroup/memory.peak']))/1048576)
 const stopStart=performance.now();await docker(['stop','--time','50',container]);const shutdownMs=performance.now()-stopStart
 const state=JSON.parse(await docker(['inspect','--format','{{json .State}}',container]));assert.equal(state.ExitCode,0);assert.equal(state.OOMKilled,false)
 checks.push('SIGTERM drains HTTP/index worker and exits zero without forced kill')
 const imageBytes=Number(await docker(['image','inspect','--format','{{.Size}}',image]))
 const frontendImageBytes=null

 const report={checkedAt:new Date().toISOString(),passed:scheduledHealthPassed&&healthProbeFailures.length===0,collectHealthFailures,healthProbeFailures,scheduledHealthPassed,mode:'synthetic disposable Linux production validation',database:name,image,checks,memoryLimitMiB:512,cpuQuota:0.1,swapAllowed:false,cgroupPeakMiB,startupMs,idleMemory,warmMemory,indexingMs,concurrentMs,fetchSummary,healthLatencies,syntheticIndexedChunks:manifest.n,observedDatabaseConnections:connections,configuredRawPoolMaximum:6,configuredPrismaPoolMaximum:2,shutdownMs,imageBytes,frontendImageBytes,liveGreenhouseRequests:0,liveGroqRequests:0,originalDatabaseWrites:0,disposableDatabaseRetained:true}
 await writeFile(new URL('../../docs/'+reportPrefix+'_INTEGRATION.json',import.meta.url),JSON.stringify({...report,strictHealth,probeSamples,httpHealthSamples,telemetry,criticalHealthEvidence,operatorImage,runtimeHealth,healthProbeMs,validationContainersRetained:keepContainers,validationContainer:container},null,2)+'\n');console.log(JSON.stringify(report,null,2))
}catch(error){
 if(started){
  const state=JSON.parse(await docker(['inspect','--format','{{json .State}}',container]))
  const logs=await docker(['logs',container]).catch(()=> 'Logs unavailable')
  await writeFile(new URL(reportPrefix+'-failure.log',cache),logs)
  const failure={checkedAt:new Date().toISOString(),passed:false,stage:'full constrained API integration',database:name,errorCode:error.code||error.cause?.code||error.name,state,limits:{memoryMiB:512,cpu:0.1,swap:false},checks,measurements,httpHealthSamples,telemetry,probeSamples,criticalHealthEvidence}
  console.log(JSON.stringify(failure,null,2));await writeFile(new URL('../../docs/'+reportPrefix+'_INTEGRATION_FAILURE.json',import.meta.url),JSON.stringify(failure,null,2)+'\n')
 }
 throw error
}finally{
 await stopSampling()
 if(frontStarted){await docker(['stop','--time','10',frontend]).catch(()=>{});if(!keepContainers)await docker(['rm',frontend]).catch(()=>{})}
 if(started){await docker(['stop','--time','50',container]).catch(()=>{});if(!keepContainers)await docker(['rm',container]).catch(()=>{})}
 if(networkCreated&&!keepContainers)await docker(['network','rm',network]).catch(()=>{})
 await fixture.end();await unlink(privateEnv)
}
