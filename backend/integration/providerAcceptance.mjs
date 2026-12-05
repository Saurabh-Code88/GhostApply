// Owns and cleans up only resources created in this invocation.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import pg from 'pg'
import {validateStorage} from './providerStorage.mjs'
const exec=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url))
if(process.argv[2]!=='--disposable-session01b1')throw Error('Explicit disposable validation opt-in required')
const prefix='ghostapply-01b1-'+Date.now(),network=prefix+'-network',volume=prefix+'-data',database=prefix+'-postgres'
const runtime='ghostapply-01b1-runtime:validation',operator='ghostapply-01b1-operator:validation'
const resources={created:[],removed:[],imagesRetained:[runtime,operator]},report={checkedAt:new Date().toISOString(),resources}
await mkdir(new URL('../.cache/',import.meta.url),{recursive:true})
const docker=async args=>(await exec('docker',args,{cwd:root,timeout:300000,maxBuffer:4*1024*1024})).stdout.trim()
const write=async()=>{
 const content=JSON.stringify(report,null,2)+'\n'
 await writeFile(new URL('../.cache/'+prefix+'-report.json',import.meta.url),content)
 await writeFile(new URL('../../docs/SESSION_01B1_VALIDATION.json',import.meta.url),content)
}
try {
 report.stage='create isolated PostgreSQL resources'
 await docker(['network','create',network]);resources.created.push(network)
 await docker(['volume','create',volume]);resources.created.push(volume)
 await docker(['run','-d','--name',database,'--network',network,'--network-alias','postgres','--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=ghostapply_s07_base','-p','127.0.0.1::5432','pgvector/pgvector:pg16']);resources.created.push(database)
 let ready=false
 for(let i=0;i<60;i++){try{await docker(['exec',database,'pg_isready','-U','postgres']);ready=true;break}catch{await new Promise(r=>setTimeout(r,500))}}
 assert.ok(ready)
 const port=(await docker(['port',database,'5432/tcp'])).split(':').at(-1)
 assert.notEqual(port,'5433')
 const fixtureUrl=new URL(`postgresql://postgres@127.0.0.1:${port}/ghostapply_s07_base`)
 fixtureUrl.password=randomBytes(24).toString('hex') // Synthetic nonempty production-config fixture; never printed.
 const url=fixtureUrl.href
 report.stage='create fixture database'
 const admin=new pg.Pool({connectionString:url})
 try{await admin.query('CREATE DATABASE ghostapply_01b1_storage')}finally{await admin.end()}
 report.stage='migrate disposable storage database'
 await docker(['run','--rm','--name',prefix+'-storage-migration','--network',network,'-e','DATABASE_URL=postgresql://postgres@postgres:5432/ghostapply_01b1_storage',operator,'npm','run','db:migrate'])
 report.stage='storage integration'
 report.storage=await validateStorage(url.replace('/ghostapply_s07_base','/ghostapply_01b1_storage'));await write()
 console.log('PASS disposable PostgreSQL identity/history/locking/lifecycle checks')
 const childEnv={...process.env,S07_FIXTURE_URL:url,S07_NETWORK:network,S07_IMAGE:runtime,S07_OPERATOR_IMAGE:operator,S07_REPORT_PREFIX:'SESSION_01B1',S07_COLLECT_HEALTH_FAILURES:'true'}
 report.stage='constrained API integration'
 try {
  const result=await exec(process.execPath,['integration/render.integration.js','--disposable-session07'],{cwd:root,env:childEnv,timeout:900000,maxBuffer:4*1024*1024})
  await writeFile(new URL('../.cache/session01b1-runtime-output.log',import.meta.url),result.stdout)
  const runtimeReport=JSON.parse(await readFile(new URL('../../docs/SESSION_01B1_INTEGRATION.json',import.meta.url),'utf8'))
  report.runtimePassed=runtimeReport.passed;report.runtimeContainer=runtimeReport.validationContainer
 }catch(error){await writeFile(new URL('../.cache/session01b1-runtime-output.log',import.meta.url),(error.stdout||'')+'\n'+(error.stderr||''));throw error}
 console.log('Constrained full API measurement completed; health acceptance: '+report.runtimePassed)
 report.stage='network-disabled constrained inference'
 const inference=await docker(['run','--rm','--name',prefix+'-inference','--network','none','--memory','512m','--memory-swap','512m','--cpus','0.1','--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,runtime,'node','integration/production.inference.js','--cached-only'])
 report.inference=JSON.parse(inference);report.passed=report.runtimePassed
 if(!report.passed)process.exitCode=1
}catch(error){report.passed=false;report.failureCode=error.code||error.name;await writeFile(new URL('../.cache/session01b1-harness-error.log',import.meta.url),String(error.stack||error)+'\n'+(error.stdout||'')+'\n'+(error.stderr||''));process.exitCode=1;console.log('Validation failed at '+report.stage+'; inspect the sanitized report and local fixture logs')}
finally{
 // Collect diagnostics before removing only this invocation's disposable resources.
 if(resources.created.includes(database))await writeFile(new URL('../.cache/'+prefix+'-postgres.log',import.meta.url),await docker(['logs',database]).catch(()=> 'Unavailable'))
 for(const [name,args] of [[database,['rm','-f',database]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(resources.created.includes(name)){
  try{await docker(args);resources.removed.push(name)}catch{resources.cleanupFailure=true}
 }
 await write()
 console.log(JSON.stringify({passed:report.passed,resources,storageChecks:report.storage?.checks.length,runtimePassed:report.runtimePassed,inference:report.inference},null,2))
}
