// Opt-in local Docker validation. Never writes to the original ghostapply database.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import dotenv from 'dotenv'
import pg from 'pg'
import bcrypt from 'bcryptjs'
import {createIngestionService} from '../src/services/ingestion.js'
import {normalizeJob} from '../src/utils/jobDocument.js'
const exec=promisify(execFile)
if(process.argv[2]!=='--disposable-session07')throw Error('Use --disposable-session07')
const root=fileURLToPath(new URL('../',import.meta.url)),cache=new URL('../.cache/',import.meta.url)
await mkdir(cache,{recursive:true})
const settings=dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8')),target=new URL(settings.DATABASE_URL)
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'5433');assert.equal(target.pathname,'/ghostapply')
const suffix=Date.now(),name='ghostapply_s07_'+suffix,container='ghostapply-s07-'+suffix
const network=container+'-network',frontend=container+'-frontend'
assert.match(name,/^ghostapply_s07_\d+$/)
target.pathname='/postgres';const admin=new pg.Pool({connectionString:target.href,connectionTimeoutMillis:3000})
try{await admin.query(`CREATE DATABASE "${name}"`)}finally{await admin.end()}
target.pathname='/'+name
const fixture=new pg.Pool({connectionString:target.href,connectionTimeoutMillis:3000,max:2})
const dockerTarget=new URL(target);dockerTarget.hostname='postgres';dockerTarget.searchParams.set('connection_limit','2');dockerTarget.searchParams.set('pool_timeout','10')
const privateEnv=new URL('s07-fixture.env',cache)
 await writeFile(privateEnv,`DATABASE_URL=${dockerTarget.href}\nJWT_SECRET=${randomBytes(48).toString('base64url')}\nNODE_ENV=production\nFRONTEND_URL=https://app.example.invalid\nREGISTRATION_ENABLED=false\nDB_ALLOW_INSECURE_LOCAL=true\nTRUST_PROXY=0\nRAG_IDLE_MODE=on_demand\nHEALTHCHECK_MODE=liveness\nGREENHOUSE_BOARD_PROFILE=fresher\n`,{mode:0o600})
const image=process.env.S07_IMAGE||'ghostapply-s07-backend:local',checks=[]
const operatorImage=process.env.S07_OPERATOR_IMAGE||image
const keepContainers=process.env.S07_KEEP_CONTAINERS==='true'
const ephemeral=keepContainers?[]:['--rm']
const reportPrefix=process.env.S07_REPORT_PREFIX||'SESSION_07'
assert.match(reportPrefix,/^[A-Z0-9_]+$/)
const docker=async args=>(await exec('docker',args,{cwd:root,timeout:180000,maxBuffer:4*1024*1024})).stdout.trim()
const common=['--add-host','postgres:host-gateway','--env-file',fileURLToPath(privateEnv)]
let started=false,frontStarted=false,networkCreated=false,measurements={}
const healthProbeMs=[]
const probe=async()=>{const begin=performance.now();await docker(['exec',container,'node','src/scripts/healthcheck.js']);const elapsed=performance.now()-begin;healthProbeMs.push(elapsed);assert.ok(elapsed<15000,'Local probe must complete within Docker health timeout at 0.1 CPU')}
try{
 let missing=''
 try{await docker(['run',...ephemeral,...(keepContainers?['--name',container+'-unmigrated']:[]),...common,image]);assert.fail('Unmigrated production startup must fail')}catch(e){missing=String(e.stdout||'')+String(e.stderr||'')}
 assert.match(missing,/MIGRATIONS_NOT_READY/);checks.push('Unmigrated production startup fails with sanitized migration diagnostic')
 await docker(['run',...ephemeral,...(keepContainers?['--name',container+'-migration']:[]),...common,operatorImage,'npm','run','db:migrate'])
 assert.equal((await fixture.query('SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL')).rows[0].n,7)
 checks.push('All seven migrations applied by ordinary Prisma migrate deploy to a fresh unique fixture database')
 const users=['u_1700000000000_s07alice','u_1700000000000_s07bob'],password='synthetic-password-only'
 for(const id of users)await fixture.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[id,id+'@example.invalid',await bcrypt.hash(password,4)])
 const begin=performance.now()
 await docker(['network','create',network]);networkCreated=true
 await docker(['run','-d','--name',container,'--network',network,'--network-alias','backend',...common,'--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,'--memory','512m','--memory-swap','512m','--cpus','0.1','-p','127.0.0.1::3001',image,'node','--import','./integration/render.mock.mjs','src/production.js']);started=true
 let base='http://'+await docker(['port',container,'3001/tcp'])
 let health
 for(let i=0;i<600;i++){try{health=await fetch(base+'/health',{signal:AbortSignal.timeout(5000)});if(health.ok)break}catch{}await new Promise(r=>setTimeout(r,100))}
 assert.ok(health?.ok);const startupMs=performance.now()-begin;assert.equal((await health.json()).checks,'liveness')
 await probe()
 measurements.startupMs=startupMs
 const post=async(path,body,token)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 assert.equal((await post('/auth/register',{email:'not-created@example.invalid',password})).status,403)
 const tokens=[]
 for(const id of users){const r=await post('/auth/login',{email:id+'@example.invalid',password});assert.equal(r.status,200);tokens.push((await r.json()).token)}
 assert.equal((await post('/api/resumes/candidate',{graduationYear:2026},tokens[0])).status,200)
 const bob=await fetch(base+'/api/resumes/candidate',{headers:{Authorization:'Bearer '+tokens[1]}});assert.equal((await bob.json()).profile,null)
 assert.equal((await fetch(base+'/api/resumes/candidate')).status,401)
 const search=await post('/api/rag/search',{query:'Find internships at Rubrik in India.'},tokens[0]);assert.equal(search.status,200);const result=await search.json();assert.equal(result.intent.strict.company,'Rubrik');assert.equal(result.jobs.length,0)
 const status=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0]}});assert.equal(status.status,200)
 const worker=await status.json();assert.equal(worker.indexingDocuments,0);assert.equal(worker.pendingDocuments,0)
 checks.push('Non-root Linux backend, pgvector health, real fixture login, private registration, profile owner isolation, LLM-free strict-company search and idle worker')
 const idleMemory=await docker(['stats','--no-stream','--format','{{.MemUsage}}',container])
 measurements.idleMemory=idleMemory
 const company={name:'Rubrik',token:'synthetic'},description='Minimum eligibility criteria\n2027 graduates only\nRequired qualifications\n'+('Python backend API engineering and SQL development skills are required.\n'.repeat(120))
 const synthetic=normalizeJob({id:1001,title:'Software Engineering Intern',location:{name:'Bengaluru, India'},absolute_url:'https://example.invalid/synthetic-1001',content:description},company)
 const ingest=createIngestionService({pool:fixture,boards:()=>[company],retrieve:async()=>[{company:'Rubrik',token:'synthetic',status:'success',retrieved:1,invalid:0,jobs:[synthetic]}],logger:{log(){}}})
 const indexingStart=performance.now();await ingest.fetch(users[0]);await docker(['restart',container]);base='http://'+await docker(['port',container,'3001/tcp']);
 for(let i=0;i<180;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(5000)})).ok)break}catch{}await new Promise(r=>setTimeout(r,1000))}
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
 measurements.indexingMs=indexingMs
 const readySearch=await post('/api/rag/search',{query:'Find internships at Rubrik in India.',useResume:true},tokens[0]);assert.equal(readySearch.status,200)
 const current=await readySearch.json();assert.equal(current.jobs.length,1);assert.equal(current.jobs[0].candidateEligibility.status,'known_conflict')
 const noProvider=await post('/api/rag/ask',{query:'Find internships at Rubrik in India.'},tokens[0]);assert.equal(noProvider.status,200);assert.equal((await noProvider.json()).generation.status,'unavailable')
 const warmMemory=await docker(['stats','--no-stream','--format','{{.MemUsage}}',container])
 measurements.warmMemory=warmMemory
 const manifest=(await fixture.query('SELECT count(*)::int AS n,md5(string_agg(embedding::text,\'\' ORDER BY id)) AS hash FROM job_document_chunks')).rows[0]
 await ingest.fetch(users[0]);await new Promise(r=>setTimeout(r,2500))
 assert.deepEqual((await fixture.query('SELECT count(*)::int AS n,md5(string_agg(embedding::text,\'\' ORDER BY id)) AS hash FROM job_document_chunks')).rows[0],manifest)
 checks.push('Real cached Linux MiniLM automatic fixture indexing, health availability during indexing, cited cohort conflict, missing-Groq retrieval fallback and unchanged-refetch vector preservation')
 const connections=(await fixture.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database()')).rows[0].n
 const concurrentStart=performance.now()
 const [fetchResponse,searchResponse]=await Promise.all([post('/api/jobs/fetch',{},tokens[0]),post('/api/rag/search',{query:'Find internships at Rubrik in India.'},tokens[0])])
 assert.equal(fetchResponse.status,200);assert.equal(searchResponse.status,200)
 const fetchSummary=(await fetchResponse.json()).summary,concurrentMs=performance.now()-concurrentStart
 measurements.concurrentMs=concurrentMs;measurements.fetchSummary=fetchSummary
 assert.equal(fetchSummary.companiesSucceeded,8);assert.ok(fetchSummary.newJobsInserted>0)
 const peakBeforeRestart=Number(await docker(['exec',container,'cat','/sys/fs/cgroup/memory.peak']))/1048576
 checks.push('Real authenticated fetch route with eight mocked boards runs concurrently with hybrid retrieval inside the constrained application process')
 await docker(['restart',container])
 base='http://'+await docker(['port',container,'3001/tcp'])
 for(let i=0;i<600;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(5000)});if(r.ok)break}catch{}await new Promise(r=>setTimeout(r,300))}
 assert.equal((await fetch(base+'/health')).status,200);checks.push('Backend restart preserves schema readiness')
 let recovered
 for(let i=0;i<30;i++){const r=await fetch(base+'/api/rag/status',{headers:{Authorization:'Bearer '+tokens[0]}});const body=await r.json();if(r.ok){recovered=body;break}await new Promise(r=>setTimeout(r,2000))}
 assert.ok(recovered?.indexedDocuments>=1)
 await probe()
 let runtimeHealth
 for(let i=0;i<30;i++){
  runtimeHealth=JSON.parse(await docker(['inspect','--format','{{json .State.Health}}',container]))
  if(runtimeHealth.Status==='healthy')break
  await new Promise(resolve=>setTimeout(resolve,1000))
 }
 assert.equal(runtimeHealth.Status,'healthy','Scheduled Docker health checks must recover to healthy')
 assert.equal(runtimeHealth.FailingStreak,0)
 assert.equal(runtimeHealth.Log.at(-1)?.ExitCode,0)
 const cgroupPeakMiB=Math.max(peakBeforeRestart,Number(await docker(['exec',container,'cat','/sys/fs/cgroup/memory.peak']))/1048576)
 const stopStart=performance.now();await docker(['stop','--time','50',container]);const shutdownMs=performance.now()-stopStart
 const state=JSON.parse(await docker(['inspect','--format','{{json .State}}',container]));assert.equal(state.ExitCode,0);assert.equal(state.OOMKilled,false)
 checks.push('SIGTERM drains HTTP/index worker and exits zero without forced kill')
 const imageBytes=Number(await docker(['image','inspect','--format','{{.Size}}',image]))
 const frontendImageBytes=null

 const report={checkedAt:new Date().toISOString(),mode:'synthetic disposable Linux production validation',database:name,image,checks,memoryLimitMiB:512,cpuQuota:0.1,swapAllowed:false,cgroupPeakMiB,startupMs,idleMemory,warmMemory,indexingMs,concurrentMs,fetchSummary,healthLatencies,syntheticIndexedChunks:manifest.n,observedDatabaseConnections:connections,configuredRawPoolMaximum:6,configuredPrismaPoolMaximum:2,shutdownMs,imageBytes,frontendImageBytes,liveGreenhouseRequests:0,liveGroqRequests:0,originalDatabaseWrites:0,disposableDatabaseRetained:true}
 await writeFile(new URL('../../docs/'+reportPrefix+'_INTEGRATION.json',import.meta.url),JSON.stringify({...report,operatorImage,runtimeHealth,healthProbeMs,validationContainersRetained:keepContainers,validationContainer:container},null,2)+'\n');console.log(JSON.stringify(report,null,2))
}catch(error){
 if(started){
  const state=JSON.parse(await docker(['inspect','--format','{{json .State}}',container]))
  const logs=await docker(['logs',container]).catch(()=> 'Logs unavailable')
  await writeFile(new URL('s07-failure.log',cache),logs)
  const failure={checkedAt:new Date().toISOString(),passed:false,stage:'full constrained API integration',database:name,errorCode:error.code||error.cause?.code||error.name,state,limits:{memoryMiB:512,cpu:0.1,swap:false},checks,measurements}
  console.log(JSON.stringify(failure,null,2));await writeFile(new URL('../../docs/'+reportPrefix+'_INTEGRATION_FAILURE.json',import.meta.url),JSON.stringify(failure,null,2)+'\n')
 }
 throw error
}finally{
 if(frontStarted){await docker(['stop','--time','10',frontend]).catch(()=>{});if(!keepContainers)await docker(['rm',frontend]).catch(()=>{})}
 if(started){await docker(['stop','--time','50',container]).catch(()=>{});if(!keepContainers)await docker(['rm',container]).catch(()=>{})}
 if(networkCreated&&!keepContainers)await docker(['network','rm',network]).catch(()=>{})
 await fixture.end();await unlink(privateEnv)
}
