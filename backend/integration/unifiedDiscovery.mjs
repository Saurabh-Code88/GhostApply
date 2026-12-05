import {validateUnifiedFlow} from './unifiedFlow.mjs'
import {validateCareerFlow} from './careerFlow.mjs'
// Disposable DB only. Never loads .env or an operator connection string.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises'
import {createHash,randomUUID} from 'node:crypto'
import pg from 'pg'
import {createHuntStore} from '../src/db/hunts.js'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {createGreenhouse} from '../src/services/greenhouse.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
import {assertProductionSchema} from '../src/config/startup.js'
const exec=promisify(execFile)
if(process.argv[2]!=='--disposable-session01f')throw Error('Disposable opt-in required')
const prefix='ghostapply-01f-'+Date.now(),network=prefix+'-network',volume=prefix+'-data',container=prefix+'-postgres'
const report={checkedAt:new Date().toISOString(),checks:[],resources:{created:[],removed:[]},passed:false}
const docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4*1024*1024})).stdout.trim()
const check=(name)=>{report.checks.push(name);console.log('PASS '+name)}
let pool,service,server
const cache=new URL('../.cache/',import.meta.url),reportUrl=new URL('../../docs/'+(process.env.VALIDATION_REPORT_PREFIX||'SESSION_01F')+'_INTEGRATION.json',import.meta.url)
report.screenshotDirectory=process.env.VALIDATION_REPORT_PREFIX?'screenshots/sprint01-integration/':'screenshots/session01f/'
await mkdir(cache,{recursive:true})
try{
 await docker(['image','inspect','pgvector/pgvector:pg16'])
 for(const [name,args] of [[network,['network','create',network]],[volume,['volume','create',volume]],[container,['run','-d','--pull','never','--name',container,'--network',network,'--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=ghostapply_01f_validation','-p','127.0.0.1::5432','pgvector/pgvector:pg16']]]){await docker(args);report.resources.created.push(name)}
 const port=(await docker(['port',container,'5432/tcp'])).split(':').at(-1)
 assert.notEqual(port,'5433')
 pool=new pg.Pool({host:'127.0.0.1',port:Number(port),database:'ghostapply_01f_validation',user:'postgres',max:6,connectionTimeoutMillis:5000})
 let ready=false
 for(let i=0;i<50;i++){try{await pool.query('SELECT 1');ready=true;break}catch{await new Promise(resolve=>setTimeout(resolve,200))}}
 assert.ok(ready)
 const migrations=(await readdir(new URL('../prisma/migrations/',import.meta.url))).filter(n=>/^\d/.test(n)).sort()
 for(const name of migrations.slice(0,-1))await pool.query(await readFile(new URL('../prisma/migrations/'+name+'/migration.sql',import.meta.url),'utf8'))
 await pool.query('CREATE TABLE _prisma_migrations(id VARCHAR(36) PRIMARY KEY,checksum VARCHAR(64) NOT NULL,finished_at TIMESTAMPTZ,migration_name VARCHAR(255) NOT NULL,logs TEXT,rolled_back_at TIMESTAMPTZ,started_at TIMESTAMPTZ NOT NULL DEFAULT now(),applied_steps_count INTEGER NOT NULL DEFAULT 0)')
 const recordMigration=async name=>pool.query('INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,applied_steps_count) VALUES($1,$2,now(),$3,1)',[randomUUID(),createHash('sha256').update(await readFile(new URL('../prisma/migrations/'+name+'/migration.sql',import.meta.url))).digest('hex'),name])
 for(const name of migrations.slice(0,-1))await recordMigration(name)
 for(const id of ['alice','bob'])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[id,id+'@example.invalid','synthetic'])
 const gh=id=>({id,title:'Backend Engineer',content:'<p>Build Python APIs in India.</p>',location:{name:'India'},absolute_url:`https://example.invalid/legacy/${id}`})
 const legacy=createIngestionService({pool,environment:{NODE_ENV:'production'},boards:()=>[{token:'legacy',name:'Fixture GH'}],retrieve:createGreenhouse({request:async()=>Response.json({jobs:[gh(1)]})}).retrieve,logger:{log(){}}})
 await legacy.fetch('alice')
 const legacyId=(await pool.query("SELECT id FROM jobs WHERE userid='alice'")).rows[0].id
 const vector='['+[1,...Array(383).fill(0)].join(',')+']'
 await pool.query("UPDATE jobs SET embedding=$1::vector,embeddingstale=false,status='SENT',draftmessage='history',sentat='2026-01-01' WHERE id=$2",[vector,legacyId])
 await pool.query("INSERT INTO jobs(id,title,company,description,url,source,createdat,updatedat) VALUES('unowned','Legacy','Legacy','unowned','https://example.invalid/unowned','legacy',now(),now())")
 await pool.query("INSERT INTO resumes(id,userid,content,embedding,createdat,updatedat) VALUES('resume','alice','synthetic',$1::vector,now(),now())",[vector])
 await pool.query("INSERT INTO candidate_profiles(userid,confirmed) VALUES('alice','{}')")
 await pool.query("INSERT INTO outreach_logs(id,jobid,message,createdat) VALUES('history',$1,'synthetic history',now())",[legacyId])
 await pool.query("INSERT INTO job_document_chunks(id,jobid,chunkindex,content,contenthash,documenthash,embeddingmodel,processingversion,tokencount,embedding) VALUES('chunk',$1,0,'synthetic','hash','doc','model','version',1,$2::vector)",[legacyId,vector])
 const tables=['users','jobs','resumes','candidate_profiles','outreach_logs','job_document_chunks','rag_index_attempts','schedules','_prisma_migrations']
 const columns={};for(const table of tables)columns[table]=(await pool.query('SELECT * FROM '+table+' LIMIT 0')).fields.map(f=>f.name)
 const fingerprint=async()=>{const data={};for(const table of tables)data[table]=(await pool.query('SELECT '+columns[table].map(c=>'"'+c+'"').join(',')+' FROM '+table+' ORDER BY 1')).rows;return createHash('sha256').update(JSON.stringify(data)).digest('hex')}
 const before=await fingerprint()
 await pool.query(await readFile(new URL('../prisma/migrations/'+migrations.at(-1)+'/migration.sql',import.meta.url),'utf8'))
 assert.equal(await fingerprint(),before)
 report.migrationPreservation={legacyColumnProjectionSha256:before,matching:true,tables:tables.length}
 await recordMigration(migrations.at(-1));await assertProductionSchema(pool)
 assert.equal((await pool.query("SELECT userid,companysourceid FROM jobs WHERE id='unowned'")).rows[0].userid,null)
 check('Additive migration preserves all legacy column values, vectors, chunks, histories and unowned ownership')
 const store=createHuntStore(pool)
 let failProvider=null,waiting=null,entered=null
 const providers=createHuntProviders({request:async(url,{signal})=>{
  if(waiting){entered?.();await new Promise((resolve,reject)=>{waiting.resolve=resolve;if(signal.aborted)reject(Error('abort'));else signal.addEventListener('abort',()=>reject(Error('abort')),{once:true})})}
  const u=new URL(url)
  if(failProvider&&u.hostname.includes(failProvider))return Response.json({}, {status:429,headers:{'retry-after':'1'}})
  if(u.hostname==='boards-api.greenhouse.io')return Response.json({jobs:[gh(1)]})
  if(u.hostname.includes('lever.co')){const host=u.hostname==='api.eu.lever.co'?'jobs.eu.lever.co':'jobs.lever.co';return Response.json([{id:'same-id',text:'Backend Engineer',descriptionPlain:'Build Python APIs.',categories:{location:'India'},hostedUrl:`https://${host}/Offline/same-id`,applyUrl:`https://${host}/Offline/same-id/apply`}])}
  if(u.hostname==='api.ashbyhq.com')return Response.json({apiVersion:'1',jobs:[{id:'ashby-id',title:'Backend Engineer',descriptionPlain:'Build Python APIs.',location:'India',isListed:true,workplaceType:'OnSite',jobUrl:'https://jobs.ashbyhq.com/Offline/ashby-id',applyUrl:'https://jobs.ashbyhq.com/Offline/ashby-id/application'},{id:'private',isListed:false}]})
  throw Error('Nonfixture request forbidden')
 }})
 service=createHuntService({pool,store,providers,environment:{GREENHOUSE_BOARDS:'cloudsek,enterpret'}})
 const add=(url,label='Fixture')=>service.add('alice',{url,label})
 const a=await add('https://boards.greenhouse.io/legacy','Fixture GH'),l=await add('https://jobs.lever.co/Offline'),eu=await add('https://jobs.eu.lever.co/Offline'),ashby=await add('https://jobs.ashbyhq.com/Offline')
 assert.equal((await service.list('bob')).length,0)
 await assert.rejects(add('https://jobs.lever.co/Offline'),e=>e.code==='SOURCE_EXISTS')
 await assert.rejects(service.patch('bob',a.id,{enabled:false}),e=>e.status===404)
 await assert.rejects(service.remove('bob',a.id),e=>e.status===404)
 assert.equal((await service.patch('alice',a.id,{label:'Fixture GH',enabled:false})).revision,2)
 await assert.rejects(store.create('alice',[a.id],'disabled-1'),e=>e.code==='INVALID_SOURCE_SELECTION')
 await service.patch('alice',a.id,{enabled:true})
 const imported=await service.importGreenhouse('alice');assert.equal(imported.length,2)
 assert.deepEqual((await service.importGreenhouse('alice')).map(x=>x.id),imported.map(x=>x.id))
 check('Owner source uniqueness, cross-owner rejection, revisions, enable/disable and explicit idempotent configured-catalog import')
 const h=await store.create('alice',[a.id,l.id,eu.id,ashby.id],'mixed-run-1')
 assert.equal((await store.create('alice',[a.id,l.id,eu.id,ashby.id],'mixed-run-1')).id,h.id)
 await assert.rejects(store.create('alice',[l.id],'mixed-run-1'),e=>e.code==='IDEMPOTENCY_CONFLICT')
 const bobSource=await service.add('bob',{url:'https://jobs.lever.co/Offline',label:'Bob fixture'})
 await assert.rejects(store.create('bob',[bobSource.id],'another-run-1'),e=>e.code==='HUNT_BUSY')
 await assert.rejects(store.get('bob',h.id),e=>e.status===404)
 service.wake();await service.drain()
 const mixed=await store.get('alice',h.id);assert.equal(mixed.status,'succeeded')
 assert.equal((await pool.query("SELECT count(*)::int n FROM jobs WHERE userid='alice' AND source='lever' AND providerjobid='same-id'")).rows[0].n,2)
 assert.equal((await pool.query("SELECT count(*)::int n FROM jobs WHERE providerjobid='private'")).rows[0].n,0)
 assert.ok(mixed.sources.every(f=>f.status==='succeeded'))
 assert.ok(mixed.sources.every(f=>!f.snapshot.identities))
 check('Mixed-provider serial hunt, regional identity isolation, public listing visibility, durable per-source progress and idempotency keys')
 const immutable=async()=>(await pool.query("SELECT id,userid,createdat,status,draftmessage,sentat,documenthash,ragindexedhash,ragindexedat,embeddingstale,encode(vector_send(embedding),'hex') bytes FROM jobs WHERE id=$1",[legacyId])).rows[0]
 const preserved=await immutable();assert.equal(preserved.status,'SENT');assert.equal(preserved.id,legacyId);assert.equal(preserved.embeddingstale,false)
 const history=(await pool.query('SELECT * FROM outreach_logs')).rows,chunks=(await pool.query('SELECT * FROM job_document_chunks')).rows
 const again=await store.create('alice',[a.id,l.id,ashby.id],'refetch-run-1');service.wake();await service.drain();assert.equal((await store.get('alice',again.id)).status,'succeeded')
 assert.deepEqual(await immutable(),preserved);assert.deepEqual((await pool.query('SELECT * FROM outreach_logs')).rows,history);assert.deepEqual((await pool.query('SELECT * FROM job_document_chunks')).rows,chunks)
 check('Provider-neutral refetch preserves existing Greenhouse ID, application history, document/hash/index markers and embedding bytes')
 failProvider='ashbyhq';const partial=await store.create('alice',[l.id,ashby.id],'partial-run-1');service.wake();await service.drain();assert.equal((await store.get('alice',partial.id)).status,'partial');failProvider=null
 check('Rate limiting affects one source without discarding another source success')
 const colliding=await store.create('alice',[a.id],'collision-run-1'),lease=await store.claim(colliding.id),f=(await store.pending(lease))[0],s=await store.begin(lease,f)
 const result=await providers.retrieve(s)
 const original=result.jobs[0]
 assert.equal(await store.save(lease,f,{...original,providerJobId:'other-id'}),'url_collision')
 const leverJob=(await pool.query("SELECT id,url,status FROM jobs WHERE userid='alice' AND source='lever' ORDER BY id LIMIT 1")).rows[0]
 await pool.query("UPDATE jobs SET status='SELECTED' WHERE id=$1",[leverJob.id])
 assert.equal(await store.save(lease,f,{...original,providerJobId:'cross-provider',hostedUrl:leverJob.url,url:leverJob.url}),'url_collision')
 assert.equal((await pool.query('SELECT status FROM jobs WHERE id=$1',[leverJob.id])).rows[0].status,'SELECTED')
 await store.completeSource(lease,f,result);await store.finish(lease)
 assert.equal((await store.get('alice',colliding.id)).status,'failed');assert.deepEqual(await immutable(),preserved)
 check('URL collisions are explicit durable outcomes and never transfer application state or overwrite another vacancy')
 const interrupted=await store.create('alice',[a.id],'recover-run-1'),oldLease=await store.claim(interrupted.id),ff=(await store.pending(oldLease))[0],ss=await store.begin(oldLease,ff)
 const rr=await providers.retrieve(ss);await store.save(oldLease,ff,rr.jobs[0])
 assert.equal(await store.claim(interrupted.id),null)
 await pool.query("UPDATE hunt_runs SET leaseuntil=now()-interval '1 second' WHERE id=$1",[interrupted.id])
 const newLease=await store.claim(interrupted.id);assert.ok(newLease);assert.notEqual(newLease.token,oldLease.token)
 await assert.rejects(store.save(oldLease,ff,rr.jobs[0]),e=>e.code==='LEASE_LOST')
 const restarted=(await store.pending(newLease))[0];await store.begin(newLease,restarted);await store.save(newLease,restarted,rr.jobs[0]);await store.completeSource(newLease,restarted,rr);await store.finish(newLease)
 assert.equal((await pool.query('SELECT count(*)::int n FROM hunt_observations WHERE fetchid=$1',[ff.id])).rows[0].n,1)
 assert.deepEqual(await immutable(),preserved)
 check('Expired lease recovery fences stale writers and resumes per-job observations idempotently')
 const startupRun=await store.create('alice',[l.id],'startup-recovery-1'),abandoned=await store.claim(startupRun.id)
 assert.ok(abandoned);await pool.query("UPDATE hunt_runs SET leaseuntil=now()-interval '1 second' WHERE id=$1",[startupRun.id])
 service.start();await service.drain();assert.equal((await store.get('alice',startupRun.id)).status,'succeeded')
 const expired=await store.create('alice',[l.id],'deadline-expired-1')
 await pool.query("UPDATE hunt_runs SET deadlineat=now()-interval '1 second' WHERE id=$1",[expired.id])
 service.wake();await service.drain();assert.equal((await store.get('alice',expired.id)).status,'failed')
 check('Startup recovery resumes abandoned work without idle polling; expired run deadlines settle durably')
 const changed=await store.create('alice',[a.id],'changed-run-1'),changedLease=await store.claim(changed.id),cf=(await store.pending(changedLease))[0]
 await store.begin(changedLease,cf);await service.patch('alice',a.id,{label:'Revised'})
 await assert.rejects(store.save(changedLease,cf,rr.jobs[0]),e=>e.code==='SOURCE_CHANGED')
 await store.failSource(changedLease,cf,'SOURCE_CHANGED');await store.finish(changedLease)
 assert.equal((await store.get('alice',changed.id)).sources[0].status,'skipped')
 const cancel=await store.create('alice',[l.id],'cancel-run-1');await store.cancel('alice',cancel.id);assert.equal((await store.get('alice',cancel.id)).sources[0].status,'cancelled')
 check('Configuration changes invalidate in-flight writes; queued cancellation durably settles all progress')
 // Exercise lifecycle machinery with explicitly trusted synthetic authority.
 // Actual provider wrapper always masks authority, so no production adapter can trigger this.
 const clean={status:'empty',counts:{retrieved:0,invalid:0},jobs:[],snapshot:{enumerationComplete:true,identityComplete:true,lifecycleAuthoritative:true,identities:[],invalidRecords:0,duplicateIdentities:0,consistencyWarnings:[]}}
 const observation=async(key,snapshot,authority)=>{const run=await store.create('alice',[a.id],key),lease=await store.claim(run.id),fetch=(await store.pending(lease))[0];await store.begin(lease,fetch);await store.completeSource(lease,fetch,{...clean,snapshot},authority);await store.finish(lease)}
 for(const snapshot of [{...clean.snapshot,truncated:true},{...clean.snapshot,identityComplete:false},{...clean.snapshot,storageFailure:true},{...clean.snapshot,transportFailure:'NETWORK'},{...clean.snapshot,consistencyWarnings:['WARNING']}])await observation('unsafe-'+report.checks.length+'-'+Math.random().toString(36).slice(2),snapshot,true)
 assert.equal((await pool.query('SELECT availability FROM jobs WHERE id=$1',[legacyId])).rows[0].availability,'open')
 await observation('no-authority-1',clean.snapshot,false)
 assert.equal((await pool.query('SELECT absencecount FROM jobs WHERE id=$1',[legacyId])).rows[0].absencecount,0)
 await observation('absence-one',clean.snapshot,true);assert.equal((await pool.query('SELECT availability FROM jobs WHERE id=$1',[legacyId])).rows[0].availability,'missing')
 await observation('absence-soon',clean.snapshot,true);assert.equal((await pool.query('SELECT absencecount FROM jobs WHERE id=$1',[legacyId])).rows[0].absencecount,1)
 await pool.query("UPDATE jobs SET firstabsentat=now()-interval '25 hours',lastabsentat=now()-interval '25 hours' WHERE id=$1",[legacyId])
 await observation('absence-later',clean.snapshot,true);assert.equal((await pool.query('SELECT availability FROM jobs WHERE id=$1',[legacyId])).rows[0].availability,'closed')
 await observation('reappearance', {...clean.snapshot,identities:['1']},false)
 assert.equal((await pool.query('SELECT availability,absencecount FROM jobs WHERE id=$1',[legacyId])).rows[0].availability,'open')
 assert.deepEqual(await immutable(),preserved)
 check('Lifecycle rejects unsafe observations; trusted synthetic authority needs two observations 24h apart; reappearance resets evidence without status changes')
 const removed=await service.remove('alice',eu.id);assert.ok(removed.removedat);assert.equal(removed.enabled,false)
 await assert.rejects(store.create('alice',[eu.id],'removed-run-1'),e=>e.code==='INVALID_SOURCE_SELECTION')
 assert.equal((await pool.query("SELECT count(*)::int n FROM jobs WHERE companysourceid=$1",[eu.id])).rows[0].n,1)
 check('Soft removal prevents selection and retains attributed historical jobs')
 // Real HTTP routes, JWT owner auth and PostgreSQL store. Provider I/O remains mocked.
 const secret='offline-integration-secret-at-least-32-bytes'
 const prisma={user:{findUnique:async({where})=>(await pool.query('SELECT id,email FROM users WHERE id=$1',[where.id])).rows[0]}}
 const app=createApp({prisma,pool,env:{JWT_SECRET:secret,FRONTEND_URL:'http://localhost:5173'},huntService:service,allowHunts:true,getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const base='http://127.0.0.1:'+server.address().port
 const api=(path,method='GET',body,user='alice')=>fetch(base+path,{method,headers:{...(user?{Authorization:'Bearer '+accessToken(user,secret)}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined})
 assert.equal((await api('/api/sources','GET',null,null)).status,401)
 assert.equal((await api('/api/hunts','POST',{requestKey:'http-run-1'},null)).status,401)
 assert.equal((await api('/api/sources/'+a.id,'PATCH',{enabled:false},'bob')).status,404)
 assert.equal((await api('/api/hunts/'+h.id,'GET',null,'bob')).status,404)
 const added=await api('/api/sources','POST',{url:'https://jobs.ashbyhq.com/HttpFixture',label:'HTTP fixture'});assert.equal(added.status,201)
 const addedId=(await added.json()).source.id
 assert.equal((await api('/api/sources')).status,200)
 assert.equal((await api('/api/sources/'+addedId,'PATCH',{enabled:false})).status,200)
 assert.equal((await api('/api/sources/'+addedId,'DELETE')).status,200)
 assert.equal((await api('/api/sources','POST',{url:'https://example.com/careers'})).status,400)
 assert.equal((await api('/api/sources/'+addedId,'DELETE',null,null)).status,401)
 const validated=await api('/api/sources/validate','POST',{url:'https://jobs.lever.co/Offline',sourceId:l.id});assert.equal(validated.status,200)
 assert.equal((await store.getSource('alice',l.id)).validationstatus,'valid')
 const cors=await fetch(base+'/api/sources/'+l.id,{method:'OPTIONS',headers:{Origin:'http://localhost:5173','Access-Control-Request-Method':'PATCH'}})
 assert.match(cors.headers.get('access-control-allow-methods'),/PATCH/);assert.match(cors.headers.get('access-control-allow-methods'),/DELETE/)
 waiting={};const begun=new Promise(resolve=>entered=resolve)
 const accepted=await api('/api/hunts','POST',{sourceIds:[l.id],requestKey:'http-durable-run'});assert.equal(accepted.status,202)
 const acceptedId=(await accepted.json()).id;await begun
 assert.equal((await store.get('alice',acceptedId)).status,'running')
 assert.equal((await api('/api/hunts','POST',{sourceIds:[l.id],requestKey:'http-overlap-run'})).status,409)
 assert.equal((await api('/api/hunts/'+acceptedId+'/cancel','POST',{})).status,200)
 waiting=null;await service.drain();assert.equal((await store.get('alice',acceptedId)).status,'cancelled')
 check('Authenticated HTTP 202 returns before completion; durable progress, global concurrent rejection, active cancellation and CORS methods are correct')
 await service.close();service=null
 await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});server=null
 const gated=createApp({prisma,pool,env:{JWT_SECRET:secret,FRONTEND_URL:'http://localhost:5173'},getDBHealth:async()=>({db:'up',vector:'ready'})})
 server=await new Promise(resolve=>{const s=gated.listen(0,'127.0.0.1',()=>resolve(s))})
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/hunts',{method:'POST',headers:{Authorization:'Bearer '+accessToken('alice',secret),'Content-Type':'application/json'},body:JSON.stringify({requestKey:'gated-run-1'})})
 assert.equal(response.status,503);assert.equal((await response.json()).error.code,'HUNT_ACTIVATION_GATED')
 check('Default application cannot activate multi-source hunts or leak provider rows into existing workflows')
 await validateUnifiedFlow({pool,check,report})
 if(process.env.VALIDATION_REPORT_PREFIX==='SPRINT_01')await validateCareerFlow({pool,check,report})
 report.passed=true
}catch(error){report.failureCode=error.code||error.name;await writeFile(new URL(prefix+'-error.log',cache),String(error.stack||error));process.exitCode=1}
finally{
 if(service)await service.close().catch(()=>{})
 if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
 await pool?.end()
 if(report.resources.created.includes(container))await writeFile(new URL(prefix+'-postgres.log',cache),await docker(['logs',container]).catch(()=>''))
 for(const [name,args] of [[container,['rm','-f',container]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(report.resources.created.includes(name)){try{await docker(args);report.resources.removed.push(name)}catch{report.cleanupFailure=true;process.exitCode=1}}
 await writeFile(new URL('../../docs/SESSION_01F_INTEGRATION_'+prefix.split('-').at(-1)+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 await writeFile(reportUrl,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
}
