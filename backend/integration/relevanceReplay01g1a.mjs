// Historical data only. No .env, provider fetches, paid inference or existing DB.
import assert from 'node:assert/strict'
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import pg from 'pg'
import {PrismaClient} from '@prisma/client'
import {ragConfig} from '../src/config/rag.js'
import {createRagService} from '../src/services/rag.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {understandQuery} from '../src/services/queryIntent.js'
import {assessConstraints,eligible,reviewEligibility} from '../src/services/jobEligibility.js'
import {classifyRole} from '../src/utils/jobDocument.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
if(!['--disposable-historical-session01g1a','--disposable-structured-session01g1a'].includes(process.argv[2]))throw Error('Disposable historical replay opt-in required')
const structuredOnly=process.argv[2]==='--disposable-structured-session01g1a',reportKind=structuredOnly?'STRUCTURED':'REPLAY'
const exec=promisify(execFile),stamp=Date.now(),prefix='ghostapply-01g1a-'+stamp,database='ghostapply_01g1a_'+stamp
const container=prefix+'-postgres',volume=prefix+'-data',network=prefix+'-network'
const docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4*1024*1024})).stdout.trim(),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const cache=new URL('../.cache/',import.meta.url),docs=new URL('../../docs/',import.meta.url),shots=new URL('screenshots/session01g1a/',docs)
const report={checkedAt:new Date().toISOString(),historical:true,checkpoint:'54ade82367d4e10df549b1ec6b711330b2e0eda6',resources:{created:[],removed:[]},checks:[],queries:[],screenshots:[],liveEmployerRequests:0,paidCalls:0,passed:false}
const check=name=>{report.checks.push(name);console.log('PASS '+name)}
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
let pool,prisma,server,vite,browser
const owner='u_1700000000000_historicalreplay',config=ragConfig(),secret=randomUUID()+randomUUID()
await mkdir(cache,{recursive:true});await mkdir(shots,{recursive:true})
try{
 const original=JSON.parse(await readFile(new URL('SESSION_01G1_LIVE.json',docs),'utf8'))
 const originalStamp=original.resources.created[0].split('-').at(-2)
 const captured=JSON.parse(await readFile(new URL('ghostapply-01g1-'+originalStamp+'-retained-jobs.json',cache),'utf8'))
 assert.equal(captured.length,64)
 report.snapshot={documents:captured.length,sha256:hash(captured),capturedAt:original.checkedAt,source:'Private retained public-job snapshot from Session 01G.1; not current listings',originalVectorsAvailable:false}
 // Baseline modules are copied only to ignored cache and use unchanged utilities.
 for(const name of ['queryIntent','jobEligibility']){
  const old=(await exec('git',['show','54ade82:backend/src/services/'+name+'.js'])).stdout.replaceAll("'../utils/","'../src/utils/").replaceAll("'../config/","'../src/config/")
  await writeFile(new URL('before01g1a-'+name+'.mjs',cache),old)
 }
 const {understandQuery:beforeIntent}=await import(new URL('before01g1a-queryIntent.mjs',cache))
 const {eligible:beforeEligible}=await import(new URL('before01g1a-jobEligibility.mjs',cache))
 for(const [name,args] of [[network,['network','create',network]],[volume,['volume','create',volume]],[container,['run','-d','--pull','never','--name',container,'--network',network,'--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB='+database,'-p','127.0.0.1::5432','pgvector/pgvector:pg16']]]){await docker(args);report.resources.created.push(name)}
 const port=Number((await docker(['port',container,'5432/tcp'])).split(':').at(-1));assert.notEqual(port,5433)
 pool=new pg.Pool({host:'127.0.0.1',port,database,user:'postgres',max:6,connectionTimeoutMillis:5000})
 for(let n=0;n<50;n++){try{await pool.query('SELECT 1');break}catch{await sleep(200)}}
 const migrations=(await readdir(new URL('../prisma/migrations/',import.meta.url))).filter(n=>/^\d/.test(n)).sort()
 for(const name of migrations)await pool.query(await readFile(new URL('../prisma/migrations/'+name+'/migration.sql',import.meta.url),'utf8'))
 report.migrationsApplied=migrations.length;assert.equal(migrations.length,8)
 const url=`postgresql://postgres@127.0.0.1:${port}/${database}?connection_limit=2&pool_timeout=5`
 prisma=new PrismaClient({datasources:{db:{url}}})
 await pool.query('INSERT INTO users(id,email,password,name,createdat,updatedat) VALUES($1,$2,$3,$4,now(),now())',[owner,'synthetic-historical@example.invalid','no-login-historical-validation','Historical 2026 Graduate'])
 await pool.query('INSERT INTO resumes(id,userid,content,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[randomUUID(),owner,'Synthetic 2026 B.Tech Computer Science and Engineering graduate. Zero professional experience. JavaScript TypeScript Node.js Express React Python PostgreSQL MongoDB REST APIs. Basic AI and RAG projects. No CGPA, enrollment, work authorization or availability asserted.'])
 await pool.query('INSERT INTO candidate_profiles(userid,confirmed) VALUES($1,$2)',[owner,JSON.stringify({graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science and Engineering',professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','Node.js','Express','React','Python','PostgreSQL','MongoDB','REST APIs','Basic AI and RAG development']})])
 const sources=[],providers=createHuntProviders({request:()=>assert.fail('Historical replay must not fetch employers')})
 for(const b of original.boards){const identity=providers.identify(b.url),id=captured.find(j=>j.company===b.label)?.companySourceId??randomUUID();await pool.query('INSERT INTO company_sources(id,userid,provider,region,boardtoken,canonicalkey,label,validationstatus,enabled) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,owner,identity.provider,identity.region,identity.token,identity.key,b.label,b.validation.status,b.validation.status!=='failed']);sources.push({id,...identity,label:b.label})}
 const jobs=captured.map(j=>({...j,jobId:j.id,roleCategory:classifyRole(j.title,j.providerMetadata?.team??''),workplaceType:j.providerMetadata?.location?.workplaceType??'unknown'}))
 for(const j of jobs)await pool.query('INSERT INTO jobs(id,userid,title,company,description,url,source,providerregion,providerjobid,boardtoken,companysourceid,location,locationeligibility,experiencelevel,employmenttype,rolecategory,documenthash,applicationurl,providermetadata,availability,embeddingstale,createdat,updatedat,lastfetchedat) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,\'open\',true,now(),now(),now())',[j.id,owner,j.title,j.company,j.description,j.url,j.provider,j.region,j.providerJobId,sources.find(s=>s.id===j.companySourceId).token,j.companySourceId,j.location,j.locationEligibility,j.experienceLevel,j.employmentType,j.roleCategory,j.documentHash,j.applicationUrl,JSON.stringify(j.providerMetadata)])
 check('Eight migrations and all 64 captured public descriptions seeded only into unique disposable database')
 if(structuredOnly){
  await pool.query('INSERT INTO users(id,email,password,name,createdat,updatedat) VALUES($1,$2,$3,$4,now(),now())',['unowned-synthetic-user','other-synthetic@example.invalid','no-login-historical-validation','Other synthetic owner'])
  const app=createApp({prisma,pool,env:{NODE_ENV:'development',JWT_SECRET:secret,DATABASE_URL:url,MULTISOURCE_HUNTS_ENABLED:'true'},getDBHealth:async()=>({db:'up',vector:'ready'})})
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
  const before=hash((await pool.query('SELECT id,documenthash,applicationurl,status FROM jobs ORDER BY id')).rows)
  const api=async(query,otherOwner=owner)=>{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/jobs?'+query,{headers:{Authorization:'Bearer '+accessToken(otherOwner,secret)}});return {status:response.status,body:await response.json()}}
  report.structured=[]
  for(const [query,total] of [['experienceLevel=entry_level',1],['roleCategory=ai_ml&employmentType=internship',1],['workplaceType=remote&locationEligibility=india_remote',8],['workplaceType=remote&locationEligibility=india_remote&roleCategory=backend',1],['workplaceType=hybrid&location=Bengaluru&roleCategory=backend',0],['provider=ashby&experienceLevel=entry_level',0]]){
   const result=await api(query);assert.equal(result.status,200);assert.equal(result.body.total,total,query)
   report.structured.push({query,total:result.body.total,constraintSummary:result.body.constraintSummary,results:result.body.jobs.map(j=>({title:j.title,company:j.company,applicationUrl:j.applicationUrl}))})
  }
  const other=await api('experienceLevel=entry_level','unowned-synthetic-user');assert.equal(other.status,200);assert.equal(other.body.total,0)
  assert.equal((await api('userId=another-owner')).status,400)
  assert.equal(hash((await pool.query('SELECT id,documenthash,applicationurl,status FROM jobs ORDER BY id')).rows),before)
  check('Actual Prisma/HTTP structured filters retain one genuine fresher, one AI intern and eight India-remote roles with exact totals and owner isolation')
  report.preservation={unchanged:true,beforeHash:before,embeddingCalls:0};report.passed=true
 }else{
 const native=createRagEmbeddings({config});let embeddingCalls=0
 const embeddings={...native,embedBatch:async texts=>{embeddingCalls+=texts.length;return native.embedBatch(texts)}}
 const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}})
 // Original G1 vectors were not archived. This is a first index in an empty test
 // DB, never a force/rebuild of existing user documents or a version change.
 report.initialIndex=await rag.index(owner,{limit:100});report.initialIndex.embeddingCalls=embeddingCalls
 assert.equal(report.initialIndex.jobsSuccessfullyIndexed,64);report.indexStatus=await rag.status(owner)
 assert.equal(report.indexStatus.pendingDocuments,0)
 const fingerprint=async()=>hash((await pool.query("SELECT j.id,j.documenthash,j.applicationurl,c.id AS chunkid,encode(vector_send(c.embedding),'hex') AS vectorbytes FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 ORDER BY j.id,c.id",[owner])).rows)
 const beforeHash=await fingerprint(),callsBefore=embeddingCalls
 check('All historical documents indexed once using cached real MiniLM; no original/user vectors were rewritten')
 const store=createHybridStore(pool,config),hybrid=createHybridRag({pool,config,store,embeddings,generator:async()=>({status:'unavailable',reason:'GENERATION_NOT_REQUESTED'})})
 const queries=[...original.queries.map(q=>({query:q.query,filters:q.requestedFilters??{},recordedBeforeCount:q.count})),
  ...['Fresher backend jobs in India.','Software engineering jobs requiring zero professional experience.','Junior backend jobs requiring zero to two years.','Remote software jobs explicitly accepting candidates in India.','Hybrid developer roles in Bengaluru.','AI engineering internships.','Full-stack internships.'].map(query=>({query})),
  {query:'Entry-level software jobs in India.',useResume:true}]
 const safeJob=j=>({jobId:j.jobId,title:j.title,company:j.company,provider:j.provider,location:j.location,applicationUrl:j.applicationUrl,hostedUrl:j.hostedUrl,review:reviewEligibility(j)})
 for(const input of queries){
  const request={query:input.query,filters:input.filters??{},useResume:input.useResume??false,limit:5}
  const intent=understandQuery(request,sources.map(s=>({name:s.label}))),old=beforeIntent(request,sources.map(s=>({name:s.label})))
  const classified=jobs.map(job=>({job,...assessConstraints(job,intent.strict)}))
  const result=await hybrid.search(owner,request)
  const valid=new Set(classified.filter(a=>a.status==='confirmed').map(a=>a.jobId??a.job.jobId))
  assert.ok(result.jobs.every(j=>valid.has(j.jobId)))
  report.queries.push({query:input.query,personalized:request.useResume,before:{intent:old.strict,recordedLiveCount:input.recordedBeforeCount??null,metadataReplayCount:jobs.filter(j=>beforeEligible(j,old.strict)).length},after:{intent:result.intent,hardConstraintMatches:classified.filter(a=>a.status==='confirmed').map(a=>safeJob(a.job)),uncertain:classified.filter(a=>a.status==='uncertain').map(a=>({title:a.job.title,company:a.job.company,reasons:a.reasons})),excluded:classified.filter(a=>a.status==='excluded').map(a=>({title:a.job.title,company:a.job.company,reasons:a.reasons})),resultCount:result.jobs.length,results:result.jobs.map(j=>({jobId:j.jobId,title:j.title,company:j.company,provider:j.provider,applicationUrl:j.applicationUrl,review:j.eligibilityReview,candidateEligibility:j.candidateEligibility?{status:j.candidateEligibility.status,conflicts:j.candidateEligibility.conflicts.map(c=>({field:c.field,expected:c.expected,candidateValue:c.candidateValue,sourceIds:c.sourceIds})),unknownFields:j.candidateEligibility.unknowns.map(c=>c.field)}:null})),retrieval:result.retrieval,constraintSummary:result.constraintSummary},hardConstraintViolations:0})
 }
 check('All eight original and eight additional historical searches have zero hard-constraint violations before and after actual vector/lexical ranking')
 assert.equal((await hybrid.search('unowned-synthetic-user',{query:'software'})).jobs.length,0)
 const keyword=createHybridRag({pool,config,store,embeddings:{embed:async()=>{throw Error('offline model fixture')}},generator:async()=>({status:'unavailable'})})
 const fallback=await keyword.search(owner,{query:'Remote software developer jobs that explicitly accept candidates in India.'})
 assert.equal(fallback.retrieval.mode,'keyword_only');assert.ok(fallback.jobs.every(j=>eligible(j,jobs.length&&understandQuery({query:'Remote software developer jobs that explicitly accept candidates in India.'}).strict)))
 check('Real SQL owner isolation and keyword-only fallback preserve the same hard constraints')
 report.noopIndex=await rag.index(owner,{limit:100});assert.equal(embeddingCalls,callsBefore);assert.equal(await fingerprint(),beforeHash)
 report.preservation={beforeHash,afterHash:await fingerprint(),embeddingCallsDuringNoopAndQueries:embeddingCalls-callsBefore,unchanged:true,scope:'All replayed jobs and freshly generated test chunk vector bytes; original local DB checked separately'}
 const app=createApp({prisma,pool,ragService:rag,ragSearchService:hybrid,env:{NODE_ENV:'development',JWT_SECRET:secret,DATABASE_URL:url,MULTISOURCE_HUNTS_ENABLED:'true',FRONTEND_URL:'http://127.0.0.1:5189'},getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js')
 vite=await createServer({root:fileURLToPath(new URL('../../frontend/',import.meta.url)),server:{host:'127.0.0.1',port:5189,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:'+server.address().port},'/auth':{target:'http://127.0.0.1:'+server.address().port}}}});await vite.listen()
 const require=createRequire(import.meta.url),{chromium}=require('playwright');browser=await chromium.launch({headless:true})
 const context=await browser.newContext({viewport:{width:1440,height:1000}})
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await context.addInitScript(token=>sessionStorage.setItem('ga_v3_token',token),accessToken(owner,secret))
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5189');await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Ask AI',exact:true}).click()
 for(const [name,query] of [['01-remote-india','Remote software developer jobs that explicitly accept candidates in India.'],['02-ai-internship','AI engineering internships.'],['03-fresher-empty','Fresher backend jobs in India.']]){
  await page.getByLabel('What would you like to find?').fill(query);const response=page.waitForResponse(r=>r.url().endsWith('/api/rag/search')&&r.request().method()==='POST');await page.getByRole('button',{name:'Search jobs',exact:true}).click();assert.equal((await response).status(),200);await page.locator('.ask-results').waitFor();await page.getByText(/Before ranking:/).waitFor();await page.screenshot({path:fileURLToPath(new URL(name+'.png',shots)),fullPage:true});report.screenshots.push('screenshots/session01g1a/'+name+'.png')
 }
 report.browserErrors=errors;assert.deepEqual(errors,[]);check('Actual frontend against historical-data backend shows independent constraints, excluded uncertainty and honest empty results')
 report.passed=true
 }
}catch(error){report.failure={code:error.code??error.name};await writeFile(new URL(prefix+'-error.log',cache),String(error.stack??error));process.exitCode=1}
finally{
 await browser?.close().catch(()=>{});await vite?.close().catch(()=>{});if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await prisma?.$disconnect();await pool?.end()
 if(report.resources.created.includes(container))await writeFile(new URL(prefix+'-postgres.log',cache),await docker(['logs',container]).catch(()=>''))
 for(const [name,args] of [[container,['rm','-f',container]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(report.resources.created.includes(name)){try{await docker(args);report.resources.removed.push(name)}catch{report.cleanupFailure=true;process.exitCode=1}}
 await writeFile(new URL('SESSION_01G1A_'+reportKind+'_'+stamp+'.json',docs),JSON.stringify(report,null,2)+'\n');await writeFile(new URL('SESSION_01G1A_'+reportKind+'.json',docs),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({finished:true,passed:report.passed,checks:report.checks.length,failure:report.failure,resources:report.resources}))
}
