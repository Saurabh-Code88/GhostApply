// Explicit live opt-in; the designated persistent PERSONAL v4 database is retained.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {randomBytes,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import dotenv from 'dotenv'
import pg from 'pg'
import {PrismaClient} from '@prisma/client'
import {createApp} from '../src/app.js'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createRagService} from '../src/services/rag.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {ragConfig} from '../src/config/rag.js'
import {assertProductionSchema} from '../src/config/startup.js'
import {reviewEligibility} from '../src/services/jobEligibility.js'
import {createCareerTransport} from '../src/services/careerTransport.js'
if(process.argv[2]!=='--personal-v4-live')throw Error('Explicit personal v4 live opt-in required')
const env=dotenv.parse(await readFile(new URL('../.env.v4.local',import.meta.url),'utf8')),url=new URL(env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5434');assert.equal(url.pathname,'/ghostapply_v4_personal');assert.equal(env.NODE_ENV,'development')
const cache=new URL('../.cache/',import.meta.url),docs=new URL('../../docs/',import.meta.url),shots=new URL('screenshots/sprint01/',docs),stamp=Date.now(),config=ragConfig(env)
await mkdir(shots,{recursive:true});await mkdir(cache,{recursive:true})
const report={checkedAt:new Date().toISOString(),passed:false,mode:'Live public APIs and permitted static career pages; real cached MiniLM; synthetic personal-v4 demo account; no application submissions or paid generation',resolutions:[],observations:[],queries:[],screenshots:[],persistentResources:{project:'ghostapply-v4-personal',container:'ghostapply-v4-personal-postgres',volume:'ghostapply_v4_personal_data',database:'ghostapply_v4_personal',port:5434,retained:true}}
const pool=new pg.Pool({connectionString:env.DATABASE_URL,max:6}),prisma=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}}),native=createHuntProviders(),nativeEmbeddings=createRagEmbeddings({config,lowPriority:true})
let server,vite,browser,hunts,worker,firstPersist,embeddingCalls=0,peak=process.memoryUsage().rss
const sample=setInterval(()=>{peak=Math.max(peak,process.memoryUsage().rss)},100),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const event=(name,data={})=>console.log(JSON.stringify({event:name,...data}))
const group=(rows,key)=>rows.reduce((a,j)=>{const v=typeof key==='function'?key(j):j[key]??'unknown';a[v]=(a[v]??0)+1;return a},{})
try{
 await assertProductionSchema(pool)
 const providers={...native,retrieve:async(source,options)=>{const started=performance.now(),r=await native.retrieve(source,options),{identities,listedIdentities,...snapshot}=r.snapshot;report.observations.push({provider:source.provider,label:source.label,status:r.status,counts:r.counts,durationMs:Math.round(performance.now()-started),snapshot:{...snapshot,identityCount:identities.length},error:r.error});event('source_fetched',{provider:source.provider,label:source.label,counts:r.counts,status:r.status});return r}}
 const embeddings={...nativeEmbeddings,embedBatch:async texts=>{embeddingCalls+=texts.length;return nativeEmbeddings.embedBatch(texts)}}
 worker=createAutomaticIndexer({pool,config,embeddings,onDemand:true,logger:{log(){},warn(){}}})
 hunts=createHuntService({pool,providers,environment:env,onPersist:()=>{firstPersist??=performance.now();worker.wake()}})
 const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}}),hybrid=createHybridRag({pool,config,embeddings,generator:async()=>({status:'unavailable',reason:'NO_GENERATION_REQUESTED'})})
 const app=createApp({prisma,pool,huntService:hunts,indexWorker:worker,ragService:rag,ragSearchService:hybrid,env:{...env,FRONTEND_URL:'http://127.0.0.1:5190'},getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});worker.start()
 const base='http://127.0.0.1:'+server.address().port
 let account;try{account=JSON.parse(await readFile(new URL('sprint01-demo-account.json',cache),'utf8'))}catch{account={email:'sprint1-demo-'+stamp+'@example.invalid',password:randomBytes(24).toString('hex'),name:'Synthetic 2026 Graduate'};await writeFile(new URL('sprint01-demo-account.json',cache),JSON.stringify(account),{mode:0o600})}
 const auth=async(path,body)=>{const r=await fetch(base+'/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok,'Local auth '+r.status);return r.json()}
 await auth('register',account);const login=await auth('login',{email:account.email,password:account.password}),owner=login.user.id
 const api=async(path,method='GET',body)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+login.token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Object.assign(Error('Local acceptance API: '+path),{code:data.error?.code??'API_FAILED'});return data}
 await api('/api/resumes/candidate','POST',{graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science and Engineering',professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','Node.js','Express','React','Python','PostgreSQL','MongoDB','REST APIs','Basic AI and RAG development']})
 const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js')
 vite=await createServer({root:fileURLToPath(new URL('../../frontend/',import.meta.url)),server:{host:'127.0.0.1',port:5190,strictPort:true,proxy:{'/api':{target:base},'/auth':{target:base}}}});await vite.listen()
 const {chromium}=createRequire(import.meta.url)('playwright');browser=await chromium.launch({headless:true})
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[]
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5190')
 await page.getByLabel('Email address').fill(account.email);await page.getByLabel('Password',{exact:true}).fill(account.password);await page.getByRole('button',{name:'Sign in',exact:true}).click()
 const nav=name=>page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name,exact:true}).click(),shot=async name=>{await page.screenshot({path:fileURLToPath(new URL(name+'.png',shots)),fullPage:true});report.screenshots.push('screenshots/sprint01/'+name+'.png')}
 const pdf=new URL('sprint01-synthetic-resume.pdf',cache),resumePage=await context.newPage();await resumePage.setContent('<h1>Synthetic 2026 B.Tech CSE graduate</h1><p>Zero professional experience.</p><p>JavaScript TypeScript Node.js Express React Python PostgreSQL MongoDB REST APIs.</p><p>Academic projects: basic AI and RAG development.</p>');await resumePage.pdf({path:fileURLToPath(pdf)});await resumePage.close();await nav('My Resume');await page.getByLabel('Choose PDF resume').setInputFiles(fileURLToPath(pdf));const uploadResponse=page.waitForResponse(r=>r.url().endsWith('/api/resumes/upload'));await page.getByRole('button',{name:/^(?:Save|Replace) resume text$/}).click();const uploaded=await uploadResponse,uploadBody=await uploaded.json();report.resumeUpload={status:uploaded.status(),code:uploadBody.error?.code,synthetic:true};assert.equal(uploaded.status(),201,JSON.stringify(report.resumeUpload));await page.getByText('Resume text saved',{exact:true}).waitFor();report.resumeUpload.saved=true;await shot('05-synthetic-resume')
 await nav('Discover Jobs');await page.getByRole('button',{name:'Import companies / starter catalog',exact:true}).click()
 await page.getByRole('button',{name:'Browse starter companies',exact:true}).click();await page.getByRole('button',{name:'Resolve selected starter companies (0)',exact:true}).waitFor();await shot('00-starter-catalog')
 const targets=[['Rubrik','https://job-boards.greenhouse.io/rubrik'],['Hevo Data','https://hevodata.com/careers/'],['Sarvam AI','https://jobs.ashbyhq.com/sarvam'],['Freshworks','https://www.freshworks.com/company/careers/'],['New Street Technologies','https://newstreettech.com/careers/software-engineer-android'],['Razorpay','https://razorpay.com/careers/'],['Drivetrain','https://jobs.lever.co/drivetrain']]
 await page.getByLabel('Import format').selectOption('csv');await page.getByLabel('Company URLs or CSV').fill('name,career_url\n'+targets.map(t=>t.join(',')).join('\n'))
 page.on('response',async response=>{if(response.url().endsWith('/api/sources/resolve-batch')){const r=await response.json().catch(()=>null);if(r)report.resolutions.push(...r.results.map(x=>({inputUrl:x.inputUrl,status:x.status,code:x.code,confidence:x.confidence,sources:x.candidates?.map(c=>c.source),evidence:x.evidence})))}})
 await page.getByRole('button',{name:'Resolve import',exact:true}).click();await page.getByText(/Detection complete\./).waitFor({timeout:180000})
 const confirm=page.getByLabel('I reviewed the evidence and confirm this uncertain or ambiguous source');for(let i=0;i<await confirm.count();i++)await confirm.nth(i).check()
 await shot('01-bulk-resolution');await page.getByRole('button',{name:'Save reviewed sources',exact:true}).click();await page.getByText(/Save complete\./).waitFor({timeout:30000})
 const sources=(await api('/api/sources')).sources.filter(s=>targets.some(t=>t[0]===s.label)&&s.enabled&&!s.removedat)
 report.savedSources=sources.map(s=>({id:s.id,provider:s.provider,label:s.label,region:s.region,canonicalkey:s.canonicalkey}));assert.ok(sources.length>=5)
 await page.getByRole('button',{name:'Import companies / starter catalog',exact:true}).click()
 for(const s of sources)await page.getByLabel('Select '+s.label,{exact:true}).check()
 const started=performance.now();await page.getByRole('button',{name:'Start hunt ('+sources.length+'/8)',exact:true}).click();await page.getByRole('region',{name:'Hunt progress'}).waitFor();await shot('02-live-hunt-progress')
 const id=await page.evaluate(()=>sessionStorage.getItem('ga_active_hunt'));let run
 for(let n=0;n<180;n++){run=await hunts.get(owner,id);if(!['queued','running','cancelling'].includes(run.status))break;await sleep(1000)}
 assert.ok(!['queued','running','cancelling'].includes(run.status));report.hunt={id,status:run.status,durationMs:Math.round(performance.now()-started),sources:run.sources}
 event('hunt_completed',{status:run.status,sources:run.sources.length})
 let status
 for(let n=0;n<240;n++){status=await worker.status(owner,await rag.status(owner));if(status.ready||status.failedDocuments>0&&status.pendingDocuments<=status.failedDocuments)break;await sleep(2000)}
 report.indexing={...status,durationFromFirstCommitMs:firstPersist?Math.round(performance.now()-firstPersist):null,documentEmbeddingCalls:embeddingCalls};event('indexing_completed',{documents:status.indexedDocuments,chunks:status.validChunks,pending:status.pendingDocuments})
 const jobs=(await pool.query('SELECT id AS "jobId",source AS provider,title,company,description,location,locationeligibility AS "locationEligibility",experiencelevel AS "experienceLevel",rolecategory AS "roleCategory",employmenttype AS "employmentType",providermetadata AS "providerMetadata",applicationurl AS "applicationUrl",url AS "hostedUrl" FROM jobs WHERE userid=$1',[owner])).rows
 report.opportunities={retained:jobs.length,providers:group(jobs,'provider'),geography:group(jobs,j=>reviewEligibility(j).geography),experience:group(jobs,j=>reviewEligibility(j).experience),employment:group(jobs,'employmentType'),confirmedZeroExperience:jobs.filter(j=>reviewEligibility(j).minimumYears===0&&!reviewEligibility(j).conflicting&&reviewEligibility(j).experience!=='senior').length,internships:jobs.filter(j=>reviewEligibility(j).experience==='internship').length}
 for(const query of ['Backend developer jobs in India for freshers.','Software engineering internships in India.','AI engineering internships.','Junior full-stack developer roles requiring up to two years of experience.','Remote software jobs explicitly accepting candidates in India.','Jobs exclusively from SmartRecruiters.']){
  const filters=query.includes('SmartRecruiters')?{provider:'smartrecruiters'}:{},r=await hybrid.search(owner,{query,filters,limit:5,useResume:query.includes('freshers')})
  report.queries.push({query,intent:r.intent.strict,count:r.jobs.length,constraintSummary:r.constraintSummary,retrieval:r.retrieval,results:r.jobs.map(j=>({title:j.title,company:j.company,provider:j.provider,applicationUrl:j.applicationUrl,review:j.eligibilityReview,candidateStatus:j.candidateEligibility?.status}))})
 }
 await page.getByRole('button',{name:'Refresh progress',exact:true}).click();await page.getByRole('button',{name:'All Jobs',exact:true}).click();await shot('03-live-results')
 await nav('Ask AI');await page.getByLabel('What would you like to find?').fill('AI engineering internships.');const response=page.waitForResponse(r=>r.url().endsWith('/api/rag/search'));await page.getByRole('button',{name:'Search jobs',exact:true}).click();assert.equal((await response).status(),200);await page.locator('.ask-results').waitFor();await shot('04-search-relevance')
 // Inspect original link attribution, without submitting or bypassing restrictions.
 report.applicationEvidence=[]
 for(const provider of [...new Set(jobs.map(j=>j.provider))]){const j=jobs.find(j=>j.provider===provider),transport=createCareerTransport({maxRequests:6});let check
  try{const r=await transport.page(j.applicationUrl??j.hostedUrl);check={status:'public_http_200',url:r.url,kind:j.applicationUrl?'application':'hosted_listing_only'}}catch(e){check={status:'not_verified',reason:e.code??'NETWORK',kind:j.applicationUrl?'application':'hosted_listing_only'}}finally{transport.close()}
  report.applicationEvidence.push({provider,title:j.title,company:j.company,hostedUrl:j.hostedUrl,applicationUrl:j.applicationUrl,missingApplicationUrl:!j.applicationUrl,check,submitted:false})}
 const fingerprint=async()=>createHash('sha256').update(JSON.stringify((await pool.query("SELECT j.id,j.documenthash,j.applicationurl,c.id AS chunkid,encode(vector_send(c.embedding),'hex') bytes FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 ORDER BY j.id,c.id",[owner])).rows)).digest('hex')
 const before=await fingerprint(),calls=embeddingCalls
 const noOp=await rag.index(owner,{limit:100});assert.equal(noOp.embeddingsGenerated,0);assert.equal(embeddingCalls,calls);assert.equal(await fingerprint(),before)
 report.noOpPreservation={beforeHash:before,afterHash:await fingerprint(),embeddingCalls:embeddingCalls-calls,unchanged:true}
 report.browserErrors=errors;assert.deepEqual(errors,[]);assert.equal(status.pendingDocuments,0);assert.ok(status.indexedDocuments>0)
 report.passed=true
}catch(error){report.failure={code:error.code??error.name};await writeFile(new URL('sprint01-live-'+stamp+'-error.log',cache),String(error.stack??error));process.exitCode=1}
finally{
 clearInterval(sample);await browser?.close().catch(()=>{});await vite?.close().catch(()=>{});await hunts?.close().catch(()=>{});await worker?.close().catch(()=>{});if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await prisma.$disconnect();await pool.end()
 report.peakProcessRssMiB=Number((peak/1048576).toFixed(2));report.memoryScope='Acceptance process including model/backend/Vite; excludes PostgreSQL and browser children, not constrained production validation'
 await writeFile(new URL('SPRINT_01_LIVE_'+stamp+'.json',docs),JSON.stringify(report,null,2)+'\n');await writeFile(new URL('SPRINT_01_LIVE.json',docs),JSON.stringify(report,null,2)+'\n');event('finished',{passed:report.passed,failure:report.failure,retained:report.opportunities?.retained})
}
