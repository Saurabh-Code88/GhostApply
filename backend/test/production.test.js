import test from 'node:test'
import assert from 'node:assert/strict'
import {runtimeConfig} from '../src/config/runtime.js'
import {startupDiagnostic,assertProductionSchema} from '../src/config/startup.js'
import {understandQuery} from '../src/services/queryIntent.js'
import {qualificationClauses} from '../src/services/qualificationEvidence.js'
import {createApp} from '../src/app.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createEmbeddingGenerator} from '../src/utils/embeddings.js'
import {embeddingWork} from '../src/services/embeddingWork.js'
import {createGreenhouse} from '../src/services/greenhouse.js'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const env={NODE_ENV:'production',JWT_SECRET:'A9vK2qR7mX4pL8sN6cT3wY5hB1dF0zJu',FRONTEND_URL:'https://app.example.invalid',DATABASE_URL:'postgresql://synthetic:fixture@db.example.invalid/test?sslmode=require&sslaccept=strict&connection_limit=3&pool_timeout=5'}

test('explicit verified employer intent is strict and explicit filters take precedence',()=>{
 assert.equal(understandQuery({query:'Find internships at Rubrik in India.'}).strict.company,'Rubrik')
 assert.equal(understandQuery({query:'Internships at Rubrik',filters:{company:'Enterpret'}}).strict.company,'Enterpret')
 assert.equal(understandQuery({query:'Internships at Rubrik',filters:{company:null}}).strict.company,undefined)
 assert.equal(understandQuery({query:'Backend positions at Enterpret'}).strict.company,'Enterpret')
 for(const query of ['React TypeScript jobs using Docker','engineering opportunities for Go developers','Jobs at unknown-company','Jobs at Rubrik and at Enterpret','Internships not at Rubrik'])assert.equal(understandQuery({query}).strict.company,undefined)
})
test('marketing milestones are not requirements even after a requirements heading',()=>{
 const facts=qualificationClauses('Requirements\nPython skills are required.\nWe raised $100 million in Series D funding.\nOur company announced a major milestone.\nOur goal is to motivate people to do their best work.\nAbout CPD\nIdentify bottlenecks by',{completeSource:true})
 assert.equal(facts.length,1);assert.match(facts[0].text,/Python/)
})
test('production configuration fails closed without exposing supplied secret values',()=>{
 assert.equal(runtimeConfig(env).registrationEnabled,false)
 assert.equal(runtimeConfig({...env,REGISTRATION_ENABLED:'true'}).registrationEnabled,true)
 for(const patch of [{JWT_SECRET:'x'.repeat(40)},{JWT_SECRET:'offline-example-secret-at-least-32-bytes'},{FRONTEND_URL:''},{DATABASE_URL:'postgresql://private-password@example.invalid/x'},{DATABASE_URL:env.DATABASE_URL.replace('sslmode=require','sslmode=disable')},{DB_SSL_REJECT_UNAUTHORIZED:'false'},{REGISTRATION_ENABLED:'yes'},{TRUST_PROXY:'true'},{RAG_EMBEDDING_CONCURRENCY:'2'},{GREENHOUSE_BOARDS:'invented'},{NODE_ENV:'prod'}]){
   assert.throws(()=>runtimeConfig({...env,...patch}),e=>e.code==='CONFIGURATION_INVALID'&&!e.message.includes('private-password'))
 }
 assert.doesNotThrow(()=>runtimeConfig({...env,DATABASE_URL:'postgresql://synthetic:fixture@postgres/test?connection_limit=3&pool_timeout=5',DB_ALLOW_INSECURE_LOCAL:'true'}))
})
test('startup diagnostics distinguish port, database, migration and config errors without reflecting details',()=>{
 for(const [code,expected] of [['EADDRINUSE','PORT_IN_USE'],['ECONNREFUSED','DATABASE_UNAVAILABLE'],['MIGRATIONS_NOT_READY','MIGRATIONS_NOT_READY'],['CONFIGURATION_INVALID','CONFIGURATION_INVALID'],['unknown','STARTUP_FAILED']]){
  const message=startupDiagnostic({code,message:'postgresql://private-secret/token'});assert.ok(message.startsWith(expected));assert.ok(!message.includes('private-secret'))
 }
})
test('production verifies every migration checksum, completion and required tables using read-only queries',async()=>{
 const root=new URL('../prisma/migrations/',import.meta.url),names=(await readdir(root)).filter(n=>/^\d/.test(n))
 const rows=await Promise.all(names.map(async name=>({migration_name:name,checksum:createHash('sha256').update(await readFile(new URL(name+'/migration.sql',root))).digest('hex'),finished_at:new Date(),rolled_back_at:null})))
 let history=rows
 const pool={query:async({text})=>{assert.match(text,/^SELECT/);return {rows:text.includes('_prisma_migrations')?history:[{vector:true,tables:true}]}}}
 await assertProductionSchema(pool)
 history=rows.slice(1);await assert.rejects(assertProductionSchema(pool),e=>e.code==='MIGRATIONS_NOT_READY')
 history=rows.map((r,i)=>i? r:{...r,checksum:'changed'});await assert.rejects(assertProductionSchema(pool),e=>e.code==='MIGRATIONS_NOT_READY')
})
test('private beta registration performs no account writes while login and owner auth remain active',async t=>{
 let writes=0
 const prisma={user:{create:()=>{writes++;assert.fail()},findUnique:async()=>null}}
 const app=createApp({env,prisma,pool:{},getDBHealth:async()=>({db:'up',vector:'ready'})})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}))
 const base='http://127.0.0.1:'+server.address().port
 const body={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'new@example.invalid',password:'synthetic-password'})}
 assert.equal((await fetch(base+'/auth/register',body)).status,403);assert.equal(writes,0)
 const compressed=await fetch(base+'/auth/login',{...body,headers:{...body.headers,'Content-Encoding':'gzip'}})
 assert.equal(compressed.status,415);assert.equal((await compressed.json()).error.code,'UNSUPPORTED_ENCODING')
 assert.equal((await fetch(base+'/auth/login',{...body,body:JSON.stringify({padding:'x'.repeat(65536)})})).status,413)
 assert.equal((await fetch(base+'/auth/login',body)).status,401)
 for(const route of ['/api/jobs','/api/resumes','/api/resumes/candidate','/api/rag/status'])assert.equal((await fetch(base+route)).status,401)
})
test('production allows only one overlapping ingestion owner without queueing another workload',async()=>{
 let release,entered
 const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r)
 const service=createIngestionService({environment:env,boards:()=>[],store:{withOwner:async(owner,work)=>{entered();await hold;return work({})}},retrieve:async()=>[],logger:{log(){}}})
 const first=service.fetch('u_1700000000000_alice');await ready
 await assert.rejects(service.fetch('u_1700000000000_bob'),e=>e.code==='FETCH_BUSY');release();await first
})
test('legacy local embeddings share inference admission and require cached assets in production',async()=>{
 let release,entered,active=0,peak=0,options
 const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r)
 const background=embeddingWork(async()=>{active++;peak=Math.max(peak,active);entered();await hold;active--},true)
 await ready
 const generate=createEmbeddingGenerator({environment:{NODE_ENV:'production'},logger:{log(){},warn(){}},loadTransformers:async()=>({env:{},pipeline:async(task,model,settings)=>{options=settings;return async()=>{active++;peak=Math.max(peak,active);active--;return {data:new Float32Array(384).fill(0.5)}}}})})
 const foreground=generate('Synthetic test text');await new Promise(r=>setImmediate(r));release();await Promise.all([background,foreground])
 assert.equal(peak,1);assert.equal(options.local_files_only,true)
})
test('aggregate discovery retention fails a complete board safely instead of accumulating unlimited source text',async()=>{
 const provider=createGreenhouse({concurrency:1,maxRetainedChars:700,request:async()=>Response.json({jobs:[{id:1,title:'Software Engineer',location:{name:'India'},absolute_url:'https://example.invalid/job',content:'Python software development skills required. '.repeat(10)}]})})
 const results=await provider.retrieve([{name:'First',token:'first'},{name:'Second',token:'second'}])
 assert.equal(results[0].status,'success');assert.equal(results[0].jobs.length,1)
 assert.equal(results[1].status,'failed');assert.equal(results[1].error.code,'CAPACITY');assert.equal(results[1].jobs.length,0)
})
test('production entrypoint enforces production mode and never reads the private development environment',()=>{
 const r=spawnSync(process.execPath,['src/production.js'],{cwd:fileURLToPath(new URL('../',import.meta.url)),env:{PATH:process.env.PATH,NODE_ENV:'development'},encoding:'utf8',timeout:10000})
 assert.equal(r.status,1);assert.match(r.stderr,/CONFIGURATION_INVALID/);assert.doesNotMatch(r.stderr,/postgresql:\/\/|JWT_SECRET=/)
})
