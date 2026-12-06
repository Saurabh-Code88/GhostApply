// Explicit opt-in. Restore the PRIVATE personal-v4 backup only into newly owned resources.
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash,randomUUID} from 'node:crypto'
import pg from 'pg'
import assert from 'node:assert/strict'
import {validatePreparationFlow} from './preparationFlow.mjs'
if(process.argv[2]!=='--disposable-sprint03')throw Error('Disposable Sprint 3 opt-in required')
const exec=promisify(execFile),stamp=Date.now(),prefix='ghostapply-sprint03-'+stamp,container=prefix+'-postgres',volume=prefix+'-data',network=prefix+'-network',database='ghostapply_sprint03_'+stamp,label='ghostapply.validation='+prefix
assert.match(prefix,/^ghostapply-sprint03-\d+$/);assert.ok(![container,volume,network,database].some(v=>['ghostapply-postgres-1','ghostapply_pgdata','ghostapply-v4-personal-postgres','ghostapply_v4_personal_data','ghostapply'].includes(v)))
const cache=new URL('../.cache/',import.meta.url),docs=new URL('../../docs/',import.meta.url),report={checkedAt:new Date().toISOString(),passed:false,checks:[],resources:{created:[],removed:[]},liveEmployerRequests:0,paidLlmCalls:0}
const docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:4*1024*1024})).stdout.trim()
const check=name=>{report.checks.push(name);console.log('PASS '+name)}
let pool
await mkdir(cache,{recursive:true})
try{
 const backup=JSON.parse(await readFile(new URL('SPRINT_03_V4_IDENTITY_BACKUP.json',docs),'utf8'));assert.equal(backup.verified,true);assert.equal(backup.migrations,10);assert.equal(backup.identity.database,'ghostapply_v4_personal');assert.match(backup.backup.relativePath,/^\.cache\/v4-backups\/personal-v4-pre-sprint03-\d+\.dump$/)
 const dump=await readFile(new URL('../'+backup.backup.relativePath,import.meta.url));assert.equal(createHash('sha256').update(dump).digest('hex'),backup.backup.sha256)
 await docker(['image','inspect','pgvector/pgvector:pg16'])
 for(const name of [container,volume,network]){const type=name===container?'container':name===volume?'volume':'network';const exists=await docker([type,'inspect',name]).then(()=>true,()=>false);assert.equal(exists,false,'Resource already exists; refusing to reuse it')}
 await docker(['network','create','--label',label,network]);report.resources.created.push(network)
 await docker(['volume','create','--label',label,volume]);report.resources.created.push(volume)
 await docker(['run','-d','--pull','never','--name',container,'--label',label,'--network',network,'--mount','type=volume,src='+volume+',dst=/var/lib/postgresql/data','-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB='+database,'-p','127.0.0.1::5432','pgvector/pgvector:pg16']);report.resources.created.push(container)
 const inspect=JSON.parse(await docker(['inspect',container]))[0],port=Number(inspect.NetworkSettings.Ports['5432/tcp'][0].HostPort)
 assert.ok(![5433,5434].includes(port));assert.equal(inspect.Config.Labels['ghostapply.validation'],prefix);assert.equal(inspect.Mounts[0].Name,volume)
 pool=new pg.Pool({host:'127.0.0.1',port,database,user:'postgres',max:6,connectionTimeoutMillis:5000})
 for(let n=0;n<50;n++){try{await pool.query('SELECT 1');break}catch{if(n===49)throw Error('Disposable PostgreSQL readiness failed');await new Promise(r=>setTimeout(r,200))}}
 assert.equal((await pool.query('SELECT current_database() name')).rows[0].name,database)
 await new Promise((resolve,reject)=>{const p=spawn('docker',['exec','-i',container,'pg_restore','--exit-on-error','--no-owner','--no-privileges','-U','postgres','-d',database],{stdio:['pipe','ignore','pipe']});let errors='';p.stderr.on('data',b=>{errors+=b});p.stdin.end(dump);p.on('error',reject);p.on('close',code=>code===0?resolve():reject(Error('Disposable restore failed: '+errors.slice(0,200))))})
 const tables=(await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename)
 const hashes=async()=>{const out={};for(const t of tables)out[t]=(await pool.query('SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),\'\' ORDER BY md5(to_jsonb(t)::text)),\'\')) hash FROM "'+t+'" t')).rows[0].hash;return out}
 const before=await hashes(),indexes=(await pool.query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY indexname")).rows
 const migration='20261209000000_research_applications',sql=await readFile(new URL('../prisma/migrations/'+migration+'/migration.sql',import.meta.url),'utf8')
 await pool.query(sql);assert.deepEqual(await hashes(),before)
 const afterIndexes=(await pool.query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY indexname")).rows
 assert.ok(indexes.every(i=>afterIndexes.some(a=>a.indexname===i.indexname&&a.indexdef===i.indexdef)))
 report.migration={name:migration,tablesPreserved:tables.length,oldIndexesPreserved:indexes.length,matching:true}
 await pool.query('INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,applied_steps_count) VALUES($1,$2,now(),$3,1)',[randomUUID(),createHash('sha256').update(sql).digest('hex'),migration])
 check('Restored historical snapshot and additive Research/Application Agent migration preserve every existing table value, embedding and index definition')
 await validatePreparationFlow({pool,report,check,databaseUrl:'postgresql://postgres@127.0.0.1:'+port+'/'+database+'?connection_limit=2&pool_timeout=5'})
 report.passed=true
}catch(error){report.failure={code:error.code??error.name};await writeFile(new URL(prefix+'-error.log',cache),String(error.stack??error));process.exitCode=1}
finally{
 await pool?.end()
 if(report.resources.created.includes(container))await writeFile(new URL(prefix+'-postgres.log',cache),await docker(['logs',container]).catch(()=>''))
 for(const [name,type,args] of [[container,'container',['rm','-f',container]],[volume,'volume',['volume','rm',volume]],[network,'network',['network','rm',network]]])if(report.resources.created.includes(name)){
  try{const [r]=JSON.parse(await docker([type,'inspect',name]));const labels=type==='container'?r.Config.Labels:r.Labels;assert.equal(labels?.['ghostapply.validation'],prefix);await docker(args);report.resources.removed.push(name)}catch{report.cleanupFailure=true;process.exitCode=1}
 }
 await writeFile(new URL('SPRINT_03_INTEGRATION_'+stamp+'.json',docs),JSON.stringify(report,null,2)+'\n');await writeFile(new URL('SPRINT_03_INTEGRATION.json',docs),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
}
