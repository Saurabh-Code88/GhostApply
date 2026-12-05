// Explicitly authorized live public ATS reads; all application/database state is disposable.
// Never loads .env, production endpoints, personal profiles or hosted model APIs.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import pg from 'pg'
import {PrismaClient} from '@prisma/client'
import {createApp} from '../src/app.js'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createRagService} from '../src/services/rag.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {reviewEligibility} from '../src/services/jobEligibility.js'
import {accessToken} from '../src/services/auth.js'
import {ragConfig} from '../src/config/rag.js'
import {assertProductionSchema} from '../src/config/startup.js'
if(process.argv[2]!=='--disposable-live-session01g1')throw Error('Explicit disposable live opt-in required')
const exec=promisify(execFile),require=createRequire(import.meta.url),stamp=Date.now()
const prefix='ghostapply-01g1-'+stamp,container=prefix+'-postgres',network=prefix+'-network',volume=prefix+'-data',database='ghostapply_01g1_'+stamp
const cache=new URL('../.cache/',import.meta.url),docs=new URL('../../docs/',import.meta.url),shots=new URL('screenshots/session01g1/',docs)
const report={checkedAt:new Date().toISOString(),checkpoint:'994a4252daf717161289fc3dc0628c26f9f649be',mode:'Real public ATS APIs, real cached MiniLM, synthetic candidate, disposable PostgreSQL; no paid generation',resources:{created:[],removed:[]},events:[],providerObservations:[],screenshots:[],queries:[],passed:false}
await mkdir(cache,{recursive:true});await mkdir(shots,{recursive:true})
const boards=JSON.parse(await readFile(new URL('./liveBoards01g1.json',import.meta.url),'utf8'))
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4*1024*1024})).stdout.trim()
const event=(name,data={})=>{report.events.push({at:new Date().toISOString(),name,...data});console.log(JSON.stringify({event:name,...data}))}
const group=(rows,key)=>rows.reduce((out,row)=>{const k=String(typeof key==='function'?key(row):row[key]??'unknown');out[k]=(out[k]||0)+1;return out},{})
let pool,prisma,hunts,worker,server,vite,browser,memoryTimer,phase='validation',firstPersist,indexEnd
let peak=process.memoryUsage().rss,embeddingCount=0,embeddingMs=0
const owner='u_1700000000000_liveacceptance',secret=randomUUID()+randomUUID(),config=ragConfig()
const safeError=e=>({code:/^[A-Z0-9_]{1,50}$/.test(e.code||'')?e.code:e.name||'FAILED'})
const rawEmbeddings=createRagEmbeddings({config,lowPriority:true})
const embeddings={...rawEmbeddings,embedBatch:async texts=>{const start=performance.now();const result=await rawEmbeddings.embedBatch(texts);embeddingMs+=performance.now()-start;embeddingCount+=texts.length;return result}}
try{
 await docker(['image','inspect','pgvector/pgvector:pg16'])
 for(const [name,args] of [[network,['network','create',network]],[volume,['volume','create',volume]],[container,['run','-d','--pull','never','--name',container,'--network',network,'--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB='+database,'-p','127.0.0.1::5432','pgvector/pgvector:pg16']]]){await docker(args);report.resources.created.push(name)}
 const port=Number((await docker(['port',container,'5432/tcp'])).split(':').at(-1));assert.notEqual(port,5433)
 pool=new pg.Pool({host:'127.0.0.1',port,database,user:'postgres',max:6,connectionTimeoutMillis:5000})
 let ready=false;for(let n=0;n<50;n++){try{await pool.query('SELECT 1');ready=true;break}catch{await sleep(200)}}assert.ok(ready)
 const migrations=(await readdir(new URL('../prisma/migrations/',import.meta.url))).filter(n=>/^\d/.test(n)).sort();assert.equal(migrations.length,8)
 await pool.query('CREATE TABLE _prisma_migrations(id VARCHAR(36) PRIMARY KEY,checksum VARCHAR(64) NOT NULL,finished_at TIMESTAMPTZ,migration_name VARCHAR(255) NOT NULL,logs TEXT,rolled_back_at TIMESTAMPTZ,started_at TIMESTAMPTZ NOT NULL DEFAULT now(),applied_steps_count INTEGER NOT NULL DEFAULT 0)')
 for(const name of migrations){const sql=await readFile(new URL('../prisma/migrations/'+name+'/migration.sql',import.meta.url));await pool.query(sql.toString());await pool.query('INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,applied_steps_count) VALUES($1,$2,now(),$3,1)',[randomUUID(),createHash('sha256').update(sql).digest('hex'),name])}
 await assertProductionSchema(pool);report.migrationsApplied=8
 const url=`postgresql://postgres@127.0.0.1:${port}/${database}?connection_limit=2&pool_timeout=5`
 prisma=new PrismaClient({datasources:{db:{url}}})
 await pool.query('INSERT INTO users(id,email,password,name,createdat,updatedat) VALUES($1,$2,$3,$4,now(),now())',[owner,'synthetic-graduate@example.invalid','no-login-validation-account','Synthetic 2026 Graduate'])
 const resume='Synthetic candidate for local product acceptance. 2026 B.Tech Computer Science and Engineering graduate. Entry-level, zero professional experience. Skills: JavaScript, TypeScript, Node.js, Express, React, Python, PostgreSQL, MongoDB, REST APIs. Basic exposure to AI and RAG development. Academic learning projects use REST APIs and a basic RAG application. No CGPA, institution, citizenship, work authorization or internship availability is asserted.'
 await pool.query('INSERT INTO resumes(id,userid,content,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[randomUUID(),owner,resume])
 await pool.query('INSERT INTO candidate_profiles(userid,confirmed) VALUES($1,$2)',[owner,JSON.stringify({graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science and Engineering',professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','Node.js','Express','React','Python','PostgreSQL','MongoDB','REST APIs','Basic AI and RAG development']})])
 const nativeProviders=createHuntProviders()
 const providers={...nativeProviders,retrieve:async(source,options)=>{const start=performance.now();const r=await nativeProviders.retrieve(source,options);const {identities,listedIdentities,...snapshot}=r.snapshot;const observation={phase,identity:r.identity,status:r.status,durationMs:Math.round(performance.now()-start),counts:r.counts,snapshot:{...snapshot,identityCount:identities?.length??0},error:r.error,classifications:{geography:group(r.jobs,'locationEligibility'),experience:group(r.jobs,'experienceLevel'),employment:group(r.jobs,'employmentType')}};report.providerObservations.push(observation);event('source_observation',{phase,key:r.identity.key,status:r.status,retrieved:r.counts.retrieved,retained:r.jobs.length,error:r.error?.code??null});return r}}
 worker=createAutomaticIndexer({pool,config,embeddings,onDemand:true,logger:{log(){},warn(){event('index_worker_temporarily_unavailable')}}})
 hunts=createHuntService({pool,providers,onPersist:()=>{firstPersist??=performance.now();worker.wake()}})
 const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}})
 const hybrid=createHybridRag({pool,config,embeddings:createRagEmbeddings({config}),generator:async()=>({status:'unavailable',reason:'GENERATION_NOT_REQUESTED_FOR_FREE_LOCAL_ACCEPTANCE'})})
 const env={NODE_ENV:'development',JWT_SECRET:secret,DATABASE_URL:url,MULTISOURCE_HUNTS_ENABLED:'true',RAG_IDLE_MODE:'on_demand',FRONTEND_URL:'http://127.0.0.1:5188'}
 const app=createApp({prisma,pool,huntService:hunts,ragService:rag,ragSearchService:hybrid,indexWorker:worker,env,getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const base='http://127.0.0.1:'+server.address().port,token=accessToken(owner,secret)
 const api=async(path,method='GET',body)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Object.assign(Error('Local acceptance API failed'),{code:data.error?.code??'API_FAILED',status:r.status});return data}
 const warm=performance.now();const warmVector=await rawEmbeddings.embed('Software engineering in India using JavaScript and Python.');assert.equal(warmVector.length,384);report.model={name:config.model,processingVersion:config.processingVersion,dimension:config.dimension,actualLocalInference:true,warmupMs:Math.round(performance.now()-warm),remoteModelRequests:0};event('local_model_ready',report.model)
 memoryTimer=setInterval(()=>{peak=Math.max(peak,process.memoryUsage().rss)},1000)
 worker.start()
 const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js'),{default:react}=await import('../../frontend/node_modules/@vitejs/plugin-react/dist/index.js')
 vite=await createServer({configFile:false,envFile:false,root:fileURLToPath(new URL('../../frontend/',import.meta.url)),plugins:[react()],server:{host:'127.0.0.1',port:5188,strictPort:true,proxy:{'/api':base,'/auth':base}}});await vite.listen()
 const ui='http://127.0.0.1:5188',{chromium}=require('playwright');browser=await chromium.launch({headless:true})
 const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'})
 await context.route('**/*',route=>new URL(route.request().url()).origin===ui?route.continue():route.abort())
 await context.addInitScript(token=>sessionStorage.setItem('ga_v3_token',token),token)
 const page=await context.newPage(),pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message))
 await page.goto(ui);await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Discover Jobs',exact:true}).click();await page.getByRole('heading',{name:'Company watchlist',exact:true}).waitFor()
 const shot=async(name,locator)=>{const path=fileURLToPath(new URL(name+'.png',shots));if(locator)await locator.screenshot({path});else await page.screenshot({path,fullPage:true});report.screenshots.push('screenshots/session01g1/'+name+'.png')}
 for(const board of boards){
  await page.getByLabel('Recruitment board URL').fill(board.url);await page.getByLabel('Company label',{exact:true}).fill(board.label);await page.getByRole('button',{name:'Add source',exact:true}).click()
  const row=page.locator('.watchlist-source').filter({has:page.getByLabel('Select '+board.label,{exact:true})});await row.waitFor()
  const response=page.waitForResponse(r=>r.url().includes('/api/sources/validate')&&r.request().method()==='POST',{timeout:70000})
  await row.getByRole('button',{name:'Validate source',exact:true}).click();const validation=await (await response).json();board.validation=validation
  event('source_validated',{company:board.label,status:validation.status??validation.error?.code})
  if(validation.error?.code==='RATE_LIMITED')await row.getByRole('button',{name:'Disable',exact:true}).click()
  await sleep(8500) // pace authenticated source operations below the existing owner rate limit
 }
 report.boards=boards
 const {sources}=await api('/api/sources');assert.equal(sources.length,8)
 await shot('01-live-watchlist')
 phase='hunt';await page.getByRole('button',{name:'Select enabled (up to 8)',exact:true}).click()
 const selected=sources.filter(s=>s.enabled&&!s.removedat).length;assert.ok(selected>0)
 const huntStart=performance.now(),accepted=page.waitForResponse(r=>r.url().endsWith('/api/hunts')&&r.request().method()==='POST')
 await page.getByRole('button',{name:`Start hunt (${selected}/8)`,exact:true}).click();const acceptedResponse=await accepted;assert.equal(acceptedResponse.status(),202);const runId=(await acceptedResponse.json()).id;report.huntId=runId
 await page.getByRole('region',{name:'Hunt progress'}).waitFor();await shot('02-live-hunt-progress',page.getByRole('region',{name:'Hunt progress'}))
 let run
 for(let n=0;n<200;n++){run=(await api('/api/hunts/'+runId)).hunt;if(!['queued','running','cancelling'].includes(run.status))break;await sleep(5000)}
 assert.ok(run&&!['queued','running','cancelling'].includes(run.status),'Bounded live hunt must settle')
 report.hunt={status:run.status,durationMs:Math.round(performance.now()-huntStart),sources:run.sources};event('hunt_settled',{status:run.status,seconds:Math.round(report.hunt.durationMs/1000)})
 await page.getByRole('button',{name:'Refresh progress',exact:true}).click()
 // The production on-demand worker's normal two-second inter-document cadence is retained.
 const indexingDeadline=Date.now()+15*60000;let status,previous=-1
 while(Date.now()<indexingDeadline){status=await worker.status(owner,await rag.status(owner));if(status.indexedDocuments!==previous){previous=status.indexedDocuments;event('index_progress',{indexed:status.indexedDocuments,available:status.availableDocuments,failed:status.failedDocuments})}if(!status.availableDocuments||status.pendingDocuments<=status.failedDocuments)break;await sleep(5000)}
 indexEnd=performance.now();report.indexing={...status,elapsedFromFirstCommitMs:firstPersist?Math.round(indexEnd-firstPersist):null,embeddingCount,embeddingInferenceMs:Math.round(embeddingMs),embeddingsPerInferenceSecond:embeddingMs?Number((embeddingCount/(embeddingMs/1000)).toFixed(2)):null,peakProcessRssMiB:Number((peak/1048576).toFixed(2)),measurementScope:'Node acceptance process: backend, MiniLM and Vite/harness; excludes Chromium child and PostgreSQL. Not constrained production acceptance.'}
 const rows=(await pool.query('SELECT id,title,company,description,source AS provider,providerregion AS region,companysourceid AS "companySourceId",providerjobid AS "providerJobId",location,locationeligibility AS "locationEligibility",experiencelevel AS "experienceLevel",employmenttype AS "employmentType",providermetadata AS "providerMetadata",applicationurl AS "applicationUrl",url,documenthash AS "documentHash",ragindexedhash FROM jobs WHERE userid=$1 ORDER BY company,title',[owner])).rows
 await writeFile(new URL(prefix+'-retained-jobs.json',cache),JSON.stringify(rows,null,2))
 const reviewed=rows.map(job=>({...job,review:reviewEligibility({...job,workplaceType:job.providerMetadata?.location?.workplaceType})}))
 const india=j=>['india','india_remote'].includes(j.review.geography)
 const confirmedJunior=j=>india(j)&&!j.review.conflicting&&j.review.requiredExperienceKnown&&j.review.minimumYears!==null&&j.review.minimumYears<=2
 const patterns={software:/software|\bsde\b/i,backend:/backend|back.end|\bsde\b/i,fullStack:/full.stack/i,ai:/\bai\b|artificial intelligence/i,machineLearning:/machine learning|\bml\b/i,softwareIntern:/intern/i}
 report.opportunities={retained:rows.length,byProvider:group(rows,'provider'),storedGeography:group(rows,'locationEligibility'),reviewedGeography:group(reviewed,j=>j.review.geography),experience:group(reviewed,j=>j.review.experience),employment:group(rows,'employmentType'),confirmedIndia:reviewed.filter(india).length,confirmedIndiaRemote:reviewed.filter(j=>j.review.geography==='india_remote'&&j.review.remote).length,declaredInternshipsIndia:reviewed.filter(j=>india(j)&&(j.review.experience==='internship'||j.employmentType==='internship')).length,explicitZeroToTwoYearsIndia:reviewed.filter(confirmedJunior).length,uncertainExperienceIndia:reviewed.filter(j=>india(j)&&(!j.review.requiredExperienceKnown||j.review.conflicting||j.review.experience==='unknown')).length,roleFamilies:Object.fromEntries(Object.entries(patterns).map(([name,p])=>[name,{confirmedIndia:reviewed.filter(j=>india(j)&&p.test(j.title)).length,explicitZeroToTwoYearsIndia:reviewed.filter(j=>confirmedJunior(j)&&p.test(j.title)).length}]))}
 const summary=j=>({jobId:j.id,title:j.title,company:j.company,provider:j.provider,region:j.region,location:j.location,hostedUrl:j.providerMetadata?.hostedUrl??j.url,applicationUrl:j.applicationUrl??(j.provider==='greenhouse'?j.url:null),experience:j.review.experience,minimumYears:j.review.minimumYears,geography:j.review.geography,workplaceType:j.providerMetadata?.location?.workplaceType??'unknown',evidenceSnippet:(j.description.split(/\n|(?<=[.!?])\s+/).find(s=>/experience|graduate|intern|qualifications/i.test(s)&&s.length>30)||j.description).split(/\s+/).slice(0,22).join(' ')})
 report.examples=[...new Map([...reviewed.filter(j=>india(j)&&/intern|junior|associate|sde.?i\b/i.test(j.title)).slice(0,8),...['greenhouse','lever','ashby'].flatMap(p=>reviewed.filter(j=>j.provider===p).slice(0,2))].map(j=>[j.id,summary(j)])).values()]
 const companySource=sources.find(s=>rows.some(j=>j.companySourceId===s.id))??sources[0]
 const cases=[['Backend developer jobs in India for freshers.',{}],['Software engineering internships in India.',{}],['Junior full-stack developer roles requiring up to two years of experience.',{}],['AI engineering internships.',{}],['Remote software developer jobs that explicitly accept candidates in India.',{}],[`Jobs from ${companySource.label}.`,{companySourceId:companySource.id}],['Jobs exclusively from Lever.',{provider:'lever'}],['Jobs exclusively from Ashby.',{provider:'ashby'}]]
 for(const [query,filters] of cases){const start=performance.now();try{const r=await api('/api/rag/search','POST',{query,filters,limit:5});report.queries.push({query,requestedFilters:filters,status:'success',count:r.jobs.length,intent:r.intent.strict,retrieval:r.retrieval,durationMs:Math.round(performance.now()-start),results:r.jobs.map(j=>({jobId:j.jobId,title:j.title,company:j.company,provider:j.provider,region:j.region,location:j.location,applicationUrl:j.applicationUrl,hostedUrl:j.hostedUrl,eligibility:j.eligibilityReview})),sourceCount:r.sources.length})}catch(e){report.queries.push({query,requestedFilters:filters,status:'failed',error:safeError(e)})}await sleep(11000)} // existing six/minute AI-work admission
 const personalized=await api('/api/rag/search','POST',{query:'Entry-level backend and full-stack software jobs in India using Node.js, React and Python.',useResume:true,limit:5})
 report.personalized={status:'success',candidateSummary:personalized.candidateSummary,resumeSummary:personalized.resumeSummary,retrieval:personalized.retrieval,results:personalized.jobs.map(j=>({jobId:j.jobId,title:j.title,company:j.company,provider:j.provider,applicationUrl:j.applicationUrl,hostedUrl:j.hostedUrl,candidateEligibility:j.candidateEligibility,evidence:j.eligibilityEvidence?.map(e=>({chunkId:e.chunkId,sourceId:e.sourceId,documentHash:e.documentHash}))})),generation:'Not requested; local deterministic retrieval only'}
 const verifier=createHybridStore(pool,config),references=personalized.sources;report.citations={references:references.length,verified:(await verifier.verify(owner,references)).length,fabricatedRejected:(await verifier.verify(owner,[{jobId:'fabricated',chunkId:'fabricated',documentHash:'fabricated'}])).length===0}
 report.links=report.examples.map(e=>({provider:e.provider,company:e.company,jobId:e.jobId,hostedUrl:e.hostedUrl,applicationUrl:e.applicationUrl,identityFromStoredVacancy:true,applicationSupplied:e.applicationUrl!==null}))
 await page.getByRole('button',{name:'All Jobs',exact:true}).click();await page.getByRole('button',{name:'Refresh job list',exact:true}).click();await sleep(1000);await shot('03-live-results')
 await page.locator('button[aria-controls=job-filter-fields]').click();await page.getByLabel('Provider',{exact:true}).selectOption('lever');await page.getByRole('button',{name:'Apply filters',exact:true}).click();await sleep(500);await shot('04-lever-filter')
 await page.locator('button[aria-controls=job-filter-fields]').click();await page.getByLabel('Provider',{exact:true}).selectOption('');await page.getByLabel('Experience',{exact:true}).selectOption('internship');await page.getByRole('button',{name:'Apply filters',exact:true}).click();await sleep(500);await shot('05-internships')
 await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Ask AI',exact:true}).click();await page.getByLabel('What would you like to find?').fill('Software engineering internships in India.');await page.getByLabel('Personalize with my resume').check();await sleep(11000);await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.locator('.ask-results').waitFor({timeout:30000});await shot('06-personalized-live-search')
 report.browserErrors=pageErrors
 // A small representative refetch only; never retry any rate-limited validation/hunt.
 const subset=['greenhouse','lever','ashby'].map(p=>sources.find(s=>s.provider===p&&run.sources.some(f=>f.sourceid===s.id&&f.status==='succeeded'))).filter(Boolean)
 if(subset.length){
  phase='refetch';const before=(await pool.query('SELECT j.id,j.source,j.providerjobid,j.companysourceid,j.documenthash,j.applicationurl,encode(vector_send(c.embedding),\'hex\') AS bytes,c.id AS chunkid FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 AND j.companysourceid=ANY($2) ORDER BY j.id,c.id',[owner,subset.map(s=>s.id)])).rows
  await worker.close();const refetch=await api('/api/hunts','POST',{sourceIds:subset.map(s=>s.id),requestKey:'live-refetch-'+stamp});let rr
  for(let n=0;n<100;n++){rr=(await api('/api/hunts/'+refetch.id)).hunt;if(!['queued','running','cancelling'].includes(rr.status))break;await sleep(5000)}
  const after=(await pool.query('SELECT j.id,j.source,j.providerjobid,j.companysourceid,j.documenthash,j.applicationurl,encode(vector_send(c.embedding),\'hex\') AS bytes,c.id AS chunkid FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 AND j.companysourceid=ANY($2) ORDER BY j.id,c.id',[owner,subset.map(s=>s.id)])).rows
  const fingerprint=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');report.refetch={status:rr.status,sources:rr.sources,beforeSha256:fingerprint(before),afterSha256:fingerprint(after),allSampledRowsUnchanged:fingerprint(before)===fingerprint(after),beforeChunkRows:before.length,afterChunkRows:after.length,closureEnabled:false}
 }
 report.passed=report.hunt.status==='succeeded'&&report.indexing.pendingDocuments===0&&report.indexing.indexedDocuments>0&&report.queries.every(q=>q.status==='success')&&report.citations.fabricatedRejected&&pageErrors.length===0
 event('acceptance_recorded',{functionalPass:report.passed,retained:rows.length,indexed:status.indexedDocuments})
}catch(error){report.failure=safeError(error);await writeFile(new URL(prefix+'-error.log',cache),String(error.stack||error));process.exitCode=1;event('acceptance_failed',safeError(error))}
finally{
 clearInterval(memoryTimer)
 await browser?.close().catch(()=>{});await vite?.close().catch(()=>{});await hunts?.close().catch(()=>{});await worker?.close().catch(()=>{})
 if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
 await prisma?.$disconnect();await pool?.end()
 if(report.resources.created.includes(container))await writeFile(new URL(prefix+'-postgres.log',cache),await docker(['logs',container]).catch(()=>''))
 for(const [name,args] of [[container,['rm','-f',container]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(report.resources.created.includes(name)){try{await docker(args);report.resources.removed.push(name)}catch{report.cleanupFailure=true;process.exitCode=1}}
 report.peakProcessRssMiB=Number((peak/1048576).toFixed(2))
 await writeFile(new URL('SESSION_01G1_LIVE_'+stamp+'.json',docs),JSON.stringify(report,null,2)+'\n');await writeFile(new URL('SESSION_01G1_LIVE.json',docs),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({finished:true,passed:report.passed,failure:report.failure??null,resources:report.resources}))
}
