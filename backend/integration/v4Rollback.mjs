// Disposable schema-aware rollback smoke. No production connection or real data.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomBytes} from 'node:crypto'
import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import bcrypt from 'bcryptjs'
if(process.argv[2]!=='--disposable-v4-rollback')throw Error('Explicit disposable opt-in required')
const exec=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url)),suffix=Date.now(),db='ghostapply-v4-rollback-db-'+suffix,api='ghostapply-v4-rollback-api-'+suffix
const image='ghostapply-v4-runtime:warmup',operator='ghostapply-v4-operator:warmup',envPath=root+'.cache/release-v4/rollback-fixture.env',created=[],checks=[]
const docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4e6})).stdout.trim()
const report={mode:'Disposable empty PostgreSQL 18 database; no production reads or writes',image,checks,passed:false}
try{
 await mkdir(root+'.cache/release-v4',{recursive:true})
 await docker(['run','-d','--name',db,'--network','none','--tmpfs','/var/lib/postgresql','-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=ghostapply_rollback','pgvector/pgvector:pg18']);created.push(db)
 let ready=false;for(let i=0;i<50;i++){try{await docker(['exec',db,'pg_isready','-U','postgres']);ready=true;break}catch{await new Promise(r=>setTimeout(r,300))}}assert.ok(ready)
 await docker(['run','--rm','--network','container:'+db,'-e','DATABASE_URL=postgresql://postgres@localhost:5432/ghostapply_rollback','--mount','type=bind,src='+root+'prisma,dst=/app/prisma,readonly',operator,'npm','run','db:migrate'])
 const sql=async text=>docker(['exec',db,'psql','-U','postgres','-d','ghostapply_rollback','-At','-c',text])
 assert.equal(await sql('SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'),'12');checks.push('All 12 migrations present without removing migration history')
 const password=randomBytes(20).toString('hex'),hash=await bcrypt.hash(password,4),owner='u_1700000000000_rollback'
 await sql("INSERT INTO users(id,email,password,createdat,updatedat) VALUES('"+owner+"','rollback@example.invalid','"+hash+"',now(),now())")
 const settings={NODE_ENV:'production',PORT:'3001',DATABASE_URL:'postgresql://postgres:'+randomBytes(24).toString('hex')+'@localhost:5432/ghostapply_rollback?connection_limit=2&pool_timeout=5',DB_ALLOW_INSECURE_LOCAL:'true',JWT_SECRET:randomBytes(48).toString('base64url'),FRONTEND_URL:'https://app.example.invalid',REGISTRATION_ENABLED:'false',RAG_IDLE_MODE:'on_demand',HEALTHCHECK_MODE:'liveness',V4_PRODUCTION_ENABLED:'false',MULTISOURCE_HUNTS_ENABLED:'false',MATCH_AGENT_ENABLED:'false',PREPARATION_AGENT_ENABLED:'false',WORKFLOW_AGENT_ENABLED:'false'}
 await writeFile(envPath,Object.entries(settings).map(([k,v])=>k+'='+v).join('\n')+'\n')
 await docker(['run','-d','--name',api,'--network','container:'+db,'--env-file',envPath,image]);created.push(api)
 const request=async(path,body,token)=>JSON.parse(await docker(['exec',api,'node','--input-type=module','-e',"const r=await fetch('http://127.0.0.1:3001'+process.argv[1],{method:process.argv[2]==='null'?'GET':'POST',headers:{'Content-Type':'application/json',...(process.argv[3]?{Authorization:'Bearer '+process.argv[3]}:{})},...(process.argv[2]!=='null'?{body:process.argv[2]}:{})});console.log(JSON.stringify({status:r.status,body:await r.json()}))",path,JSON.stringify(body??null),token||'']))
 ready=false;for(let i=0;i<50;i++){try{if((await request('/health')).status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,300))}assert.ok(ready);checks.push('Accepted runtime starts against expanded schema with v4 flags OFF')
 assert.equal((await request('/api/jobs')).status,401)
 const login=await request('/auth/login',{email:'rollback@example.invalid',password});assert.equal(login.status,200);const token=login.body.token
 for(const path of ['/auth/me','/api/jobs','/api/jobs/stats','/api/resumes','/api/resumes/candidate','/api/rag/status'])assert.equal((await request(path,null,token)).status,200,path)
 assert.equal((await request('/api/rag/search',{query:'Frontend internships in India',filters:{company:'Rubrik'}},token)).status,200)
 checks.push('Legacy authentication, job browsing/stats, resume/candidate access and strict RAG search work')
 for(const [path,body]of [['/api/discovery/search',{query:'Frontend internships in India'}],['/api/matches',null],['/api/preparation/packages',null],['/api/workflow/dashboard',null]])assert.equal((await request(path,body,token)).status,503,path)
 checks.push('New v4 execution surfaces remain gated; no recurring workflow or provider call starts')
 report.passed=true
}finally{
 for(const name of created.reverse())await docker(['rm','-f',name]).catch(()=>{})
 await unlink(envPath).catch(()=>{})
 await writeFile(new URL('../../docs/V4_ROLLBACK_COMPATIBILITY.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report))
}
