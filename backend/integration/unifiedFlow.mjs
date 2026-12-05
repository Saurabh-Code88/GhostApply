import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {PrismaClient} from '@prisma/client'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createRagService} from '../src/services/rag.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {createIngestionStore} from '../src/db/ingestion.js'
import {createRagStore} from '../src/db/rag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
import {ragConfig} from '../src/config/rag.js'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)

export async function validateUnifiedFlow({pool,check,report}){
 const diagnose=client=>{if(client.unifiedDiagnostic)return;client.unifiedDiagnostic=true;const query=client.query.bind(client);client.query=async(...args)=>{try{return await query(...args)}catch(error){await writeFile(new URL('../.cache/session01f-sql-error.log',import.meta.url),JSON.stringify({code:error.code,message:error.message,position:error.position,query:typeof args[0]==='string'?args[0]:args[0].text},null,2));throw error}}}
 pool.on('acquire',diagnose)
 const owner='u_1700000000000_unified',secret='offline-unified-validation-secret-32-bytes'
 const url=`postgresql://postgres@127.0.0.1:${pool.options.port}/${pool.options.database}?connection_limit=2&pool_timeout=5`
 const prisma=new PrismaClient({datasources:{db:{url}}})
 let server,vite,browser,hunts,worker,held,release,version=1,rateLimited=false,modelCalls=0
 const config=ragConfig(),vector=[1,...Array(383).fill(0)]
 const embeddings={tokenizer:async()=>({encode:text=>Array.from(text),model_max_length:256}),embed:async()=>vector,embedBatch:async texts=>{modelCalls+=texts.length;return texts.map(()=>vector)}}
 const description=()=>`Required qualifications:\nBuild Python and PostgreSQL APIs. No professional experience required. Graduation year: 2027 graduates only.\nResponsibilities:\nDevelop reliable backend services in India.${version>1?'\nAdditional requirement: C++ programming experience.':''}`
 const request=async(endpoint,{signal}={})=>{
  const u=new URL(endpoint),token=u.pathname.split('/').filter(Boolean).at(-1)
  if(held)await new Promise((resolve,reject)=>{release=resolve;signal?.addEventListener('abort',()=>reject(Object.assign(Error('Cancelled fixture'),{code:'TIMEOUT'})),{once:true})})
  if(rateLimited&&u.hostname==='api.ashbyhq.com')return new Response('',{status:429,headers:{'Retry-After':'1'}})
  if(u.hostname==='boards-api.greenhouse.io')return Response.json({jobs:[{id:501,title:'Backend Engineer',content:'<p>'+description().replaceAll('\n','</p><p>')+'</p>',location:{name:'Bengaluru, India'},absolute_url:'https://boards.greenhouse.io/unified/jobs/501'}]})
  if(u.hostname.includes('api.')&&u.hostname.includes('lever.co'))return Response.json([{id:'same-posting',text:'Backend Engineer',descriptionPlain:description(),categories:{location:'Bengaluru, India',commitment:'Full-time',department:'Engineering'},workplaceType:'on-site',hostedUrl:`https://jobs.${u.hostname.includes('.eu.')?'eu.':''}lever.co/${token}/same-posting`,applyUrl:`https://jobs.${u.hostname.includes('.eu.')?'eu.':''}lever.co/${token}/same-posting/apply`}])
  assert.equal(u.hostname,'api.ashbyhq.com','Only deterministic mocked provider endpoints may be requested')
  return Response.json({apiVersion:'1',jobs:[{id:'ashby-posting',title:'Backend Engineer',location:'Bengaluru, India',isRemote:true,workplaceType:'Hybrid',employmentType:'FullTime',isListed:true,descriptionPlain:description(),jobUrl:'https://jobs.ashbyhq.com/unified/ashby-posting',applyUrl:'https://jobs.ashbyhq.com/unified/ashby-posting/application'},{id:'hidden',title:'Hidden Backend Engineer',isListed:false,descriptionPlain:'not public'}]})
 }
 try{
  await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,'unified@example.invalid','synthetic'])
  await pool.query('INSERT INTO resumes(id,userid,content,createdat,updatedat) VALUES($1,$2,$3,now(),now())',['unified-resume',owner,'Python PostgreSQL projects; graduated 2026.'])
  await pool.query('INSERT INTO candidate_profiles(userid,confirmed) VALUES($1,$2)',[owner,JSON.stringify({graduationYear:2026,confirmedSkills:['Python'],professionalExperienceYears:0})])
  const providers=createHuntProviders({request,cooldown:{get:()=>0,set(){}}})
  const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}})
  worker=createAutomaticIndexer({pool,config,embeddings,onDemand:true,intervalMs:20,logger:{log(){},warn(){}}})
  hunts=createHuntService({pool,providers,environment:{NODE_ENV:'test',MULTISOURCE_HUNTS_ENABLED:'true',JWT_SECRET:secret},onPersist:()=>worker.wake()})
  const hybrid=createHybridRag({pool,config,embeddings,generator:async()=>({status:'unavailable',reason:'OFFLINE_VALIDATION'})})
  const app=createApp({prisma,pool,huntService:hunts,ragService:rag,ragSearchService:hybrid,indexWorker:worker,env:{NODE_ENV:'test',JWT_SECRET:secret,DATABASE_URL:url,MULTISOURCE_HUNTS_ENABLED:'true',FRONTEND_URL:'http://localhost:5173,http://127.0.0.1:5187'},getDBHealth:async()=>({db:'up',vector:'ready'})})
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
  const base='http://127.0.0.1:'+server.address().port,token=accessToken(owner,secret)
  const api=async(path,method='GET',body,otherToken=token)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+otherToken,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
  const waitRun=async id=>{for(let n=0;n<100;n++){const h=await hunts.get(owner,id);if(!['queued','running','cancelling'].includes(h.status))return h;await new Promise(r=>setTimeout(r,50))}throw Error('Hunt did not settle')}
  const sources=[]
  for(const [url,label] of [['https://boards.greenhouse.io/unified','Unified GH'],['https://jobs.lever.co/unified','Unified Lever'],['https://jobs.eu.lever.co/unified','Unified Lever EU'],['https://jobs.ashbyhq.com/unified','Unified Ashby']]){const r=await api('/api/sources','POST',{url,label});assert.equal(r.status,201);sources.push(r.data.source)}
  assert.equal((await api('/api/sources','POST',{url:'https://jobs.lever.co/unified'})).status,409)
  assert.equal((await api('/api/sources/'+sources[0].id,'PATCH',{enabled:false},accessToken('bob',secret))).status,404)
  const run=await api('/api/hunts','POST',{sourceIds:sources.map(s=>s.id),requestKey:'unified-first'});assert.equal(run.status,202)
  assert.equal((await waitRun(run.data.id)).status,'succeeded')
  const jobs=()=>pool.query('SELECT id,source,providerregion,documenthash,ragindexedhash,embeddingstale,applicationurl,providermetadata FROM jobs WHERE userid=$1 ORDER BY id',[owner]).then(r=>r.rows)
  assert.equal((await jobs()).length,4)
  assert.equal((await pool.query("SELECT count(*)::int n FROM jobs WHERE userid=$1 AND providerjobid='hidden'",[owner])).rows[0].n,0)
  check('Unified HTTP source creation and 202 hunt persist all providers, separate Lever regions, and exclude unlisted Ashby jobs')
  // Start the actual on-demand indexer after persistence; no real model download/inference.
  worker.start();worker.wake()
  for(let n=0;n<300;n++){if((await rag.status(owner)).ready)break;await new Promise(r=>setTimeout(r,30))}
  assert.equal((await rag.status(owner)).indexedDocuments,4)
  const before=await jobs(),chunkBefore=(await pool.query('SELECT c.id,c.embedding::text, c.documenthash FROM job_document_chunks c JOIN jobs j ON j.id=c.jobid WHERE j.userid=$1 ORDER BY c.id',[owner])).rows,callsBefore=modelCalls
  const rerun=await api('/api/hunts','POST',{sourceIds:sources.map(s=>s.id),requestKey:'unified-refetch'});assert.equal((await waitRun(rerun.data.id)).status,'succeeded')
  assert.deepEqual((await jobs()).map(j=>[j.id,j.documenthash,j.ragindexedhash]),before.map(j=>[j.id,j.documenthash,j.ragindexedhash]))
  assert.deepEqual((await pool.query('SELECT c.id,c.embedding::text,c.documenthash FROM job_document_chunks c JOIN jobs j ON j.id=c.jobid WHERE j.userid=$1 ORDER BY c.id',[owner])).rows,chunkBefore)
  assert.equal(modelCalls,callsBefore)
  check('Actual automatic indexing covers four sources; unchanged refetch preserves IDs, hashes and every chunk vector without embedding calls')
  const search=await api('/api/rag/search','POST',{query:'Python PostgreSQL backend',limit:10,useResume:true});assert.equal(search.status,200,JSON.stringify(search.data))
  assert.equal(search.data.jobs.length,4);assert.deepEqual(new Set(search.data.jobs.map(j=>j.provider)),new Set(['greenhouse','lever','ashby']))
  assert.equal(search.data.resumeSummary.used,true)
  assert.ok(search.data.jobs.every(j=>j.candidateEligibility&&j.applicationUrl&&j.hostedUrl))
  const hybridStore=createHybridStore(pool,config)
  assert.equal((await hybridStore.verify('bob',search.data.sources)).length,0)
  assert.equal((await hybridStore.verify(owner,[{chunkId:'fabricated',jobId:'fabricated',documentHash:'fabricated'}])).length,0)
  for(const [filters,n] of [[{provider:'lever'},2],[{companySourceId:sources[2].id},1],[{workplaceType:'hybrid'},1],[{employmentType:'full_time'},3]]){
   const r=await api('/api/rag/search','POST',{query:'Python',filters,limit:10});assert.equal(r.status,200);assert.equal(r.data.jobs.length,n,JSON.stringify(filters))
  }
  const company=await hybrid.search(owner,{query:'Python at Unified Ashby',limit:10});assert.equal(company.intent.strict.company,'Unified Ashby');assert.equal(company.jobs.length,1)
  const remote=await hybrid.search(owner,{query:'Python',filters:{remote:true},limit:10});assert.equal(remote.jobs.length,0)
  const vectors=await createRagStore(pool,config).search(owner,vector,20,{provider:'lever',companySourceId:sources[2].id});assert.ok(vectors.length);assert.ok(vectors.every(c=>c.region==='eu'))
  for(const j of search.data.jobs){if(j.provider==='lever')assert.ok(j.applicationUrl.endsWith('/apply'));if(j.provider==='ashby')assert.ok(j.applicationUrl.endsWith('/application'));assert.ok(search.data.sources.some(s=>s.jobId===j.jobId&&s.applicationUrl===j.applicationUrl))}
  check('Mixed vector/lexical/hybrid and personalized retrieval, strict filters, owned company intent, hybrid geography, original links and citation rejection pass')
  version=2
  const changed=await api('/api/hunts','POST',{sourceIds:[sources[1].id],requestKey:'unified-changed'});await waitRun(changed.data.id)
  for(let n=0;n<300;n++){if((await rag.status(owner)).ready)break;await new Promise(r=>setTimeout(r,30))}
  assert.ok(modelCalls>callsBefore);assert.equal((await rag.status(owner)).ready,true)
  const after=await jobs();assert.equal(after.find(j=>j.id===before.find(x=>x.source==='ashby').id).documenthash,before.find(x=>x.source==='ashby').documenthash)
  rateLimited=true
  const partial=await api('/api/hunts','POST',{sourceIds:[sources[0].id,sources[3].id],requestKey:'unified-partial'});assert.equal((await waitRun(partial.data.id)).status,'partial');rateLimited=false
  check('Changed documents index incrementally; independent provider 429 leaves partial success and existing searchable data intact')
  // Real Chromium + real React + real authenticated API + disposable database.
  const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js')
  await createIngestionStore(pool,{durableAdmission:true}).withOwner(owner,async()=>{
   await assert.rejects(hunts.create(owner,{sourceIds:[sources[0].id],requestKey:'legacy-admission-held'}),e=>e.code==='HUNT_BUSY')
  })
  check('Legacy synchronous discovery and durable hunts reject concurrent admission in both directions')
  const {default:react}=await import('../../frontend/node_modules/@vitejs/plugin-react/dist/index.js')
  vite=await createServer({configFile:false,envFile:false,root:fileURLToPath(new URL('../../frontend/',import.meta.url)),plugins:[react()],server:{host:'127.0.0.1',port:5187,strictPort:true,proxy:{'/api':base,'/auth':base}}});await vite.listen()
  const ui='http://127.0.0.1:'+vite.httpServer.address().port
  const {chromium}=require('playwright');browser=await chromium.launch({headless:true})
  const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'})
  await context.route('**/*',route=>new URL(route.request().url()).origin===ui?route.continue():route.abort())
  await context.addInitScript(token=>sessionStorage.setItem('ga_v3_token',token),token)
  const page=await context.newPage(),pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message))
  await page.goto(ui);await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Discover Jobs',exact:true}).click()
  await page.getByRole('heading',{name:'Company watchlist',exact:true}).waitFor()
  const screenshots=new URL('../../docs/'+report.screenshotDirectory,import.meta.url);await mkdir(screenshots,{recursive:true})
  const shot=async name=>page.screenshot({path:fileURLToPath(new URL(name+'.png',screenshots)),fullPage:true})
  await page.getByLabel('Career page or recruitment board URL').fill('https://jobs.lever.co/browserfixture')
  await page.getByLabel('Company label',{exact:true}).fill('Browser Fixture')
  await page.getByRole('button',{name:'Detect source',exact:true}).click()
  await page.getByText('Detection: resolved',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Add source',exact:true}).click();await page.getByLabel('Select Browser Fixture').waitFor()
  await page.locator('.watchlist-source').filter({hasText:'Browser Fixture'}).getByRole('button',{name:'Validate source',exact:true}).click()
  await page.getByText('Validation: valid',{exact:true}).waitFor()
  await shot('01-watchlist-desktop')
  await page.getByLabel('Select Browser Fixture').check()
  held=true
  await page.getByRole('button',{name:'Start hunt (1/8)',exact:true}).click()
  await page.getByRole('region',{name:'Hunt progress'}).waitFor()
  for(let n=0;n<100&&!release;n++)await new Promise(r=>setTimeout(r,20))
  assert.ok(release)
  const savedId=await page.evaluate(()=>sessionStorage.getItem('ga_active_hunt'));assert.ok(savedId)
  await page.reload();await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Discover Jobs',exact:true}).click()
  await page.getByRole('region',{name:'Hunt progress'}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('ga_active_hunt')),savedId)
  await shot('02-hunt-progress-refresh')
  const legacy=createIngestionService({pool,durableAdmission:true,boards:()=>[],retrieve:async()=>{throw Error('Legacy mocked retrieval must not start during a durable hunt')},logger:{log(){}}})
  await assert.rejects(legacy.fetch(owner),e=>e.code==='HUNT_BUSY')
  held=false;release();release=null
  assert.equal((await waitRun(savedId)).status,'succeeded')
  await page.getByRole('button',{name:'Refresh progress',exact:true}).click()
  await page.getByRole('heading',{name:'Hunt: succeeded',exact:true}).waitFor()
  await page.getByLabel('Select Browser Fixture').check()
  held=true
  await page.getByRole('button',{name:'Start hunt (1/8)',exact:true}).click()
  await page.getByRole('button',{name:'Cancel hunt',exact:true}).waitFor()
  await page.getByRole('button',{name:'Cancel hunt',exact:true}).click()
  const cancelledId=await page.evaluate(()=>sessionStorage.getItem('ga_active_hunt'))
  assert.equal((await waitRun(cancelledId)).status,'cancelled');held=false;release?.();release=null
  await page.getByRole('button',{name:'Refresh progress',exact:true}).click()
  await page.getByRole('button',{name:'All Jobs',exact:true}).click()
  await page.getByRole('heading',{name:/opportunities/}).waitFor()
  await page.locator('button.job-card').filter({hasText:'Browser Fixture'}).click()
  await shot('03-unified-results-desktop')
  const original=page.getByRole('link',{name:'Original application',exact:true});assert.ok((await original.getAttribute('href')).includes('/apply'))
  await page.setViewportSize({width:390,height:844});await shot('04-watchlist-mobile')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Mobile layout must not overflow')
  await page.setViewportSize({width:1440,height:1100})
  await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Ask AI',exact:true}).click()
  await page.getByLabel('What would you like to find?').fill('Python PostgreSQL')
  await page.getByText('Refine strict constraints',{exact:false}).click()
  await page.getByLabel('Provider',{exact:true}).selectOption('lever')
  await page.getByLabel('Company source',{exact:true}).selectOption(sources[2].id)
  await page.getByLabel('Personalize with my resume').check()
  await page.getByRole('button',{name:'Search jobs',exact:true}).click()
  await page.getByRole('heading',{name:'1 matching role',exact:true}).waitFor()
  assert.ok((await page.getByRole('link',{name:'Original job application',exact:true}).getAttribute('href')).includes('jobs.eu.lever.co'))
  await shot('05-personalized-search-citations')
  assert.deepEqual(pageErrors,[])
  report.screenshots=['01-watchlist-desktop','02-hunt-progress-refresh','03-unified-results-desktop','04-watchlist-mobile','05-personalized-search-citations'].map(n=>report.screenshotDirectory+n+'.png')
  check('Real browser adds a source, starts a durable hunt, restores it after refresh, renders unified jobs and original links at desktop/mobile widths')
  report.unified={indexedProviders:3,regionalSources:4,embeddingCalls:modelCalls,externalEmployerRequests:0,paidLlmRequests:0}
 }finally{
  held=false;release?.()
  await browser?.close();await vite?.close();await hunts?.close();await worker?.close()
  if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
  await prisma.$disconnect()
  pool.off('acquire',diagnose)
 }
}
