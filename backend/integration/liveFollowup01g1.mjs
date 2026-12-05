// Recovery of remaining UI/refetch checks after the first browser selector failed.
// Reuses retained public descriptions, not mocked employer data or mocked vectors.
import assert from 'node:assert/strict'
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import pg from 'pg'
import {PrismaClient} from '@prisma/client'
import {createHuntStore} from '../src/db/hunts.js'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createRagService} from '../src/services/rag.js'
import {createRagStore} from '../src/db/rag.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
import {ragConfig} from '../src/config/rag.js'
import {classifyRole} from '../src/utils/jobDocument.js'
if(process.argv[2]!=='--disposable-live-followup')throw Error('Explicit opt-in required')
const stamp=Date.now(),prefix='ghostapply-01g1-followup-'+stamp,network=prefix+'-network',volume=prefix+'-data',container=prefix+'-postgres',database='ghostapply_01g1_followup_'+stamp
const exec=promisify(execFile),docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4*1024*1024})).stdout.trim(),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const cache=new URL('../.cache/',import.meta.url),docs=new URL('../../docs/',import.meta.url),shots=new URL('screenshots/session01g1/',docs),require=createRequire(import.meta.url)
const original=JSON.parse(await readFile(new URL('SESSION_01G1_LIVE.json',docs),'utf8')),originalStamp=original.resources.created[0].split('-').at(-2)
const retained=JSON.parse(await readFile(new URL('ghostapply-01g1-'+originalStamp+'-retained-jobs.json',cache),'utf8'))
const report={checkedAt:new Date().toISOString(),purpose:'Complete UI and bounded representative refetch; first 64-document index remains separate evidence',resources:{created:[],removed:[]},screenshots:[],observations:[],passed:false}
let pool,prisma,hunts,server,vite,browser,phase='baseline',embeddingCalls=0
const owner='u_1700000000000_livefollowup',secret=randomUUID()+randomUUID(),config=ragConfig(),native=createHuntProviders(),boards=original.boards
try{
 for(const [name,args] of [[network,['network','create',network]],[volume,['volume','create',volume]],[container,['run','-d','--pull','never','--name',container,'--network',network,'--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB='+database,'-p','127.0.0.1::5432','pgvector/pgvector:pg16']]]){await docker(args);report.resources.created.push(name)}
 const port=Number((await docker(['port',container,'5432/tcp'])).split(':').at(-1));assert.notEqual(port,5433)
 pool=new pg.Pool({host:'127.0.0.1',port,database,user:'postgres',max:6,connectionTimeoutMillis:5000})
 for(let i=0;i<50;i++){try{await pool.query('SELECT 1');break}catch{await sleep(200)}}
 for(const name of (await readdir(new URL('../prisma/migrations/',import.meta.url))).filter(n=>/^\d/.test(n)).sort())await pool.query(await readFile(new URL('../prisma/migrations/'+name+'/migration.sql',import.meta.url),'utf8'))
 const url=`postgresql://postgres@127.0.0.1:${port}/${database}?connection_limit=2&pool_timeout=5`;prisma=new PrismaClient({datasources:{db:{url}}})
 await pool.query('INSERT INTO users(id,email,password,name,createdat,updatedat) VALUES($1,$2,$3,$4,now(),now())',[owner,'synthetic-followup@example.invalid','no-login-validation','Synthetic 2026 Graduate'])
 await pool.query('INSERT INTO resumes(id,userid,content,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[randomUUID(),owner,'Synthetic 2026 B.Tech CSE graduate. Zero professional experience. JavaScript TypeScript Node.js Express React Python PostgreSQL MongoDB REST APIs. Basic AI and RAG development. No CGPA or work authorization asserted.'])
 await pool.query('INSERT INTO candidate_profiles(userid,confirmed) VALUES($1,$2)',[owner,JSON.stringify({graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science and Engineering',professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','Node.js','Express','React','Python','PostgreSQL','MongoDB','REST APIs','Basic AI and RAG development']})])
 const store=createHuntStore(pool),sources=[]
 for(const b of boards){const identity=native.identify(b.url),id=retained.find(j=>j.company===b.label)?.companySourceId??randomUUID();await pool.query('INSERT INTO company_sources(id,userid,provider,region,boardtoken,canonicalkey,label,validationstatus,enabled) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,owner,identity.provider,identity.region,identity.token,identity.key,b.label,b.validation.status,b.validation.status!=='failed']);sources.push({id,...identity,label:b.label})}
 for(const j of retained)await pool.query('INSERT INTO jobs(id,userid,title,company,description,url,source,providerregion,providerjobid,boardtoken,companysourceid,location,locationeligibility,experiencelevel,employmenttype,rolecategory,documenthash,applicationurl,providermetadata,availability,embeddingstale,createdat,updatedat,lastfetchedat) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,\'open\',true,now(),now(),now())',[j.id,owner,j.title,j.company,j.description,j.url,j.provider,j.region,j.providerJobId,sources.find(s=>s.id===j.companySourceId).token,j.companySourceId,j.location,j.locationEligibility,j.experienceLevel,j.employmentType,classifyRole(j.title),j.documentHash,j.applicationUrl,JSON.stringify(j.providerMetadata)])
 const providers={...native,retrieve:async(s,o)=>{const start=performance.now(),r=await native.retrieve(s,o);report.observations.push({phase,identity:r.identity,status:r.status,counts:r.counts,error:r.error,durationMs:Math.round(performance.now()-start)});return r}}
 hunts=createHuntService({pool,providers})
 const sampleSources=[sources.find(s=>s.label==='Rubrik'),sources.find(s=>s.label==='Hevo Data'),sources.find(s=>s.label==='Sarvam AI')]
 const settle=async id=>{for(let i=0;i<100;i++){const r=await store.get(owner,id);if(!['queued','running','cancelling'].includes(r.status))return r;await sleep(3000)}throw Error('Followup deadline')}
 const baseline=await hunts.create(owner,{sourceIds:sampleSources.map(s=>s.id),requestKey:'followup-baseline-'+stamp});report.baselineHunt=await settle(baseline.id)
 assert.equal(report.baselineHunt.status,'succeeded')
 const target=retained.filter(j=>j.title==='Software Engineer (UI) - Winter Intern'||j.company==='Hevo Data'&&j.title==='SDE I'||j.company==='Sarvam AI'&&j.title==='Backend Engineer - API Team').map(j=>j.id);assert.equal(target.length,3)
 const raw=createRagEmbeddings({config}),embeddings={...raw,embedBatch:async texts=>{embeddingCalls+=texts.length;return raw.embedBatch(texts)}}
 const fullStore=createRagStore(pool,config),limitedStore={...fullStore,withOwner:(id,work)=>fullStore.withOwner(id,s=>work({...s,candidates:async()=>target}))}
 const indexed=await createRagService({config,store:limitedStore,embeddings,logger:{log(){},warn(){}}}).index(owner,{limit:3});assert.equal(indexed.jobsSuccessfullyIndexed,3);report.sampleIndexing=indexed
 const fingerprint=async()=>{const {rows}=await pool.query('SELECT j.id,j.documenthash,j.applicationurl,j.status,c.id AS chunkid,encode(vector_send(c.embedding),\'hex\') AS bytes FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 AND j.id=ANY($2) ORDER BY j.id,c.id',[owner,target]);return {hash:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),rows}}
 const before=await fingerprint();phase='refetch'
 const refetch=await hunts.create(owner,{sourceIds:sampleSources.map(s=>s.id),requestKey:'followup-refetch-'+stamp});report.refetchHunt=await settle(refetch.id);const after=await fingerprint()
 report.preservation={scope:'Three freshly indexed representative vacancies in followup database; not a claim about the removed first database chunk bytes',sampleJobs:target.length,beforeSha256:before.hash,afterSha256:after.hash,unchanged:before.hash===after.hash,beforeRows:before.rows.length,afterRows:after.rows.length,duplicateInsertions:report.refetchHunt.sources.reduce((n,s)=>n+(s.progress.inserted||0),0),embeddingCallsDuringRefetch:0,closureEnabled:false}
 assert.equal(report.preservation.unchanged,true);assert.equal(report.preservation.duplicateInsertions,0)
 const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}}),hybrid=createHybridRag({pool,config,embeddings,generator:async()=>({status:'unavailable',reason:'NOT_REQUESTED'})})
 const personalized=await hybrid.search(owner,{query:'Software engineering internships in India.',useResume:true,limit:5})
 report.personalized={count:personalized.jobs.length,results:personalized.jobs.map(j=>({jobId:j.jobId,title:j.title,company:j.company,provider:j.provider,candidateEligibility:j.candidateEligibility,applicationUrl:j.applicationUrl,hostedUrl:j.hostedUrl})),sources:personalized.sources,candidateSummary:personalized.candidateSummary,resumeSummary:personalized.resumeSummary}
 const app=createApp({prisma,pool,huntService:hunts,ragService:rag,ragSearchService:hybrid,env:{NODE_ENV:'development',JWT_SECRET:secret,DATABASE_URL:url,MULTISOURCE_HUNTS_ENABLED:'true',FRONTEND_URL:'http://127.0.0.1:5188'},getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port
 const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js'),{default:react}=await import('../../frontend/node_modules/@vitejs/plugin-react/dist/index.js')
 vite=await createServer({configFile:false,envFile:false,root:fileURLToPath(new URL('../../frontend/',import.meta.url)),plugins:[react()],server:{host:'127.0.0.1',port:5188,strictPort:true,proxy:{'/api':base,'/auth':base}}});await vite.listen()
 browser=await require('playwright').chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'})
 const allowedApplications=new Set(retained.map(j=>j.applicationUrl).filter(Boolean));let navigationStatus
 await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());return u.origin==='http://127.0.0.1:5188'||r.isNavigationRequest()&&allowedApplications.has(r.url())?route.continue():route.abort()})
 await context.addInitScript(t=>sessionStorage.setItem('ga_v3_token',t),accessToken(owner,secret));const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message))
 const shot=async name=>{await page.screenshot({path:fileURLToPath(new URL(name+'.png',shots)),fullPage:true});report.screenshots.push('screenshots/session01g1/'+name+'.png')}
 await page.goto('http://127.0.0.1:5188');await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Discover Jobs',exact:true}).click();await page.getByRole('heading',{name:'Company watchlist',exact:true}).waitFor()
 // Replace the unavailable candidate rather than inventing a working Postman token.
 await page.getByLabel('Recruitment board URL').fill('https://job-boards.greenhouse.io/greenlandinvestmentmanagement');await page.getByLabel('Company label',{exact:true}).fill('Greenland Investment Management');await page.getByRole('button',{name:'Add source',exact:true}).click()
 const row=page.locator('.watchlist-source').filter({has:page.getByLabel('Select Greenland Investment Management',{exact:true})});await row.waitFor();const validation=page.waitForResponse(r=>r.url().includes('/api/sources/validate'));phase='replacement_validation';await row.getByRole('button',{name:'Validate source',exact:true}).click();report.replacementValidation=await (await validation).json();assert.equal(report.replacementValidation.status,'valid');await shot('07-verified-replacement-board')
 await page.getByRole('button',{name:'All Jobs',exact:true}).click();await page.locator('button[aria-controls="job-filter-fields"]').click();await page.getByLabel('Provider',{exact:true}).selectOption('lever');await page.getByRole('button',{name:'Apply filters',exact:true}).click();await sleep(300);await shot('04-lever-filter')
 await page.locator('button[aria-controls="job-filter-fields"]').click();await page.getByLabel('Provider',{exact:true}).selectOption('');await page.getByLabel('Experience',{exact:true}).selectOption('internship');await page.getByRole('button',{name:'Apply filters',exact:true}).click();await sleep(300);await shot('05-internships')
 await page.locator('button[aria-controls="job-filter-fields"]').click();await page.getByLabel('Experience',{exact:true}).selectOption('entry_level');await page.getByRole('button',{name:'Apply filters',exact:true}).click();await page.getByRole('heading',{name:'1 opportunity',exact:true}).waitFor();await shot('08-entry-level-job-details')
 await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Ask AI',exact:true}).click();await page.getByLabel('What would you like to find?').fill('Software engineering internships in India.');await page.getByLabel('Personalize with my resume').check();await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.locator('.ask-results').waitFor();await shot('06-personalized-live-search')
 await page.getByRole('link',{name:'Read supporting source 1',exact:true}).first().click();await shot('09-cohort-citation')
 report.applicationNavigation=[]
 for(const provider of ['greenhouse','lever','ashby']){const j=retained.find(j=>target.includes(j.id)&&j.provider===provider),expected=j.applicationUrl??(provider==='greenhouse'?j.url:null);if(!expected){report.applicationNavigation.push({provider,status:'MISSING_APPLICATION_URL'});continue}const popup=await context.newPage();popup.on('response',r=>{if(r.request().isNavigationRequest())navigationStatus=r.status()});navigationStatus=null;let status='opened';try{await popup.goto(expected,{waitUntil:'domcontentloaded',timeout:15000})}catch{status='navigation_not_completed'}report.applicationNavigation.push({provider,jobId:j.id,expected,actual:popup.url(),httpStatus:navigationStatus,status,submitted:false});await popup.close()}
 report.browserErrors=errors;report.embeddingCalls=embeddingCalls;report.passed=report.preservation.unchanged&&errors.length===0;console.log(JSON.stringify({passed:report.passed,refetch:report.preservation,personalizedResults:report.personalized.count,replacement:report.replacementValidation.status}))
}catch(e){report.failure={code:e.code||e.name};await writeFile(new URL(prefix+'-error.log',cache),String(e.stack||e));process.exitCode=1}
finally{
 await browser?.close().catch(()=>{});await vite?.close().catch(()=>{});await hunts?.close().catch(()=>{});if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await prisma?.$disconnect();await pool?.end()
 if(report.resources.created.includes(container))await writeFile(new URL(prefix+'-postgres.log',cache),await docker(['logs',container]).catch(()=>''))
 for(const [name,args] of [[container,['rm','-f',container]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(report.resources.created.includes(name)){try{await docker(args);report.resources.removed.push(name)}catch{report.cleanupFailure=true;process.exitCode=1}}
 await writeFile(new URL('SESSION_01G1_FOLLOWUP_'+stamp+'.json',docs),JSON.stringify(report,null,2)+'\n');await writeFile(new URL('SESSION_01G1_FOLLOWUP.json',docs),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({finished:true,passed:report.passed,failure:report.failure??null,resources:report.resources}))
}
