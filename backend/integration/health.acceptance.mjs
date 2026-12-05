import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import pg from 'pg'
import {validateStorage} from './providerStorage.mjs'
const exec=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url))
if(process.argv[2]!=='--disposable-session01b2')throw Error('Explicit isolated acceptance opt-in required')
const series=process.env.HEALTH_RUN_SERIES||'INITIAL'
assert.match(series,/^[A-Z0-9_]+$/)
const image=process.env.HEALTH_RUNTIME_IMAGE||'ghostapply-01b2-runtime:validation',operator=process.env.HEALTH_OPERATOR_IMAGE||'ghostapply-01b2-operator:validation',runs=[]
const runCount=Number(process.env.HEALTH_RUN_COUNT||2)
assert.ok([1,2].includes(runCount))
const docker=async args=>(await exec('docker',args,{timeout:180000,maxBuffer:4*1024*1024})).stdout.trim()
const save=()=>writeFile(new URL('../../docs/SESSION_01B2_'+series+'_ACCEPTANCE.json',import.meta.url),JSON.stringify({passed:runs.length===runCount&&runs.every(r=>r.passed),requiredRuns:runCount,runs},null,2)+'\n')
for(let run=1;run<=runCount;run++){
 const prefix='ghostapply-01b2-run'+run+'-'+Date.now(),network=prefix+'-network',volume=prefix+'-data',database=prefix+'-postgres',created=[],removed=[]
 const result={run,prefix,image,created,removed};runs.push(result)
 try{
  await docker(['network','create',network]);created.push(network)
  await docker(['volume','create',volume]);created.push(volume)
  await docker(['run','-d','--name',database,'--network',network,'--network-alias','postgres','--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=ghostapply_s07_base','-p','127.0.0.1::5432','pgvector/pgvector:pg16']);created.push(database)
  const port=(await docker(['port',database,'5432/tcp'])).split(':').at(-1);assert.notEqual(port,'5433')
  const url=new URL(`postgresql://postgres@127.0.0.1:${port}/ghostapply_s07_base`);url.password=randomBytes(24).toString('hex')
  let ready=false
  for(let i=0;i<60;i++){
   const connection=new pg.Client({connectionString:url.href,connectionTimeoutMillis:1000})
   try{await connection.connect();await connection.query('SELECT 1');ready=true;break}catch{await new Promise(r=>setTimeout(r,500))}finally{await connection.end()}
  }
  assert.ok(ready)
  const admin=new pg.Pool({connectionString:url.href})
  try{await admin.query('CREATE DATABASE ghostapply_01b1_storage')}finally{await admin.end()}
  await docker(['run','--rm','--name',prefix+'-storage-migration','--network',network,'-e','DATABASE_URL=postgresql://postgres@postgres:5432/ghostapply_01b1_storage',operator,'npm','run','db:migrate'])
  result.storage=await validateStorage(url.href.replace('/ghostapply_s07_base','/ghostapply_01b1_storage'))
  const reportPrefix='SESSION_01B2_'+series+'_RUN'+run
  const env={...process.env,S07_FIXTURE_URL:url.href,S07_NETWORK:network,S07_IMAGE:image,S07_OPERATOR_IMAGE:operator,S07_REPORT_PREFIX:reportPrefix,S07_COLLECT_HEALTH_FAILURES:'false',S07_STRICT_HEALTH:'true',S07_HEALTH_PROBE:'shell'}
  const output=await exec(process.execPath,['integration/render.integration.js','--disposable-session07'],{cwd:root,env,timeout:900000,maxBuffer:8*1024*1024})
  await writeFile(new URL('../.cache/'+prefix+'-api.log',import.meta.url),output.stdout)
  const report=JSON.parse(await readFile(new URL('../../docs/'+reportPrefix+'_INTEGRATION.json',import.meta.url),'utf8'))
  assert.equal(report.passed,true);assert.equal(report.strictHealth,true);assert.equal(report.collectHealthFailures,false)
  assert.equal(report.criticalHealthEvidence.length,3)
  result.passed=true;result.apiReport=reportPrefix+'_INTEGRATION.json';result.runtimeContainer=report.validationContainer
 }catch(error){result.passed=false;result.failureCode=error.code||error.name;await writeFile(new URL('../.cache/'+prefix+'-error.log',import.meta.url),String(error.stack||error)+'\n'+(error.stdout||'')+'\n'+(error.stderr||''))}
 finally{
  if(created.includes(database))await writeFile(new URL('../.cache/'+prefix+'-postgres.log',import.meta.url),await docker(['logs',database]).catch(()=> 'Unavailable'))
  for(const [name,args] of [[database,['rm','-f',database]],[volume,['volume','rm',volume]],[network,['network','rm',network]]])if(created.includes(name)){try{await docker(args);removed.push(name)}catch{result.cleanupFailure=true}}
  await save();console.log(JSON.stringify(result,null,2))
 }
}
if(!runs.every(r=>r.passed&&!r.cleanupFailure))process.exitCode=1
