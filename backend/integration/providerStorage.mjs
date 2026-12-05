// Only called against the uniquely created Session 01B.1 fixture DB.
import assert from 'node:assert/strict'
import pg from 'pg'
import {createGreenhouse} from '../src/services/greenhouse.js'
import {createIngestionService} from '../src/services/ingestion.js'
import {createIngestionStore} from '../src/db/ingestion.js'
export async function validateStorage(connectionString) {
 const url=new URL(connectionString)
 assert.equal(url.hostname,'127.0.0.1');assert.notEqual(url.port,'5433');assert.equal(url.pathname,'/ghostapply_01b1_storage')
 const pool=new pg.Pool({connectionString,max:6}),checks=[]
 const company={name:'Fixture employer',token:'fixture'},raw=id=>({id,title:'Backend Engineer',content:'<p>Build Python APIs in India.</p>',location:{name:'India'},absolute_url:`https://example.invalid/${id}`})
 let payload={jobs:[raw(1)]},snapshots
 const adapter=createGreenhouse({request:async()=>Response.json(payload)})
 const service=createIngestionService({pool,boards:()=>[company],retrieve:adapter.retrieve,logger:{log(){}},onSnapshot:value=>{snapshots=value}})
 try {
  for(const owner of ['alice','bob'])await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,owner+'@example.invalid','synthetic'])
  assert.equal((await service.fetch('alice')).newJobsInserted,1)
  const job=(await pool.query("SELECT * FROM jobs WHERE userid='alice'")).rows[0]
  const vector='['+Array(384).fill(0.25).join(',')+']'
  await pool.query("UPDATE jobs SET embedding=$1::vector,embeddingstale=false,status='SENT',draftmessage='synthetic history',sentat='2026-01-01' WHERE id=$2",[vector,job.id])
  await pool.query("INSERT INTO outreach_logs(id,jobid,message,createdat) VALUES('history',$1,'synthetic history',now())",[job.id])
  await pool.query("INSERT INTO resumes(id,userid,content,embedding,createdat,updatedat) VALUES('resume','alice','synthetic resume',$1::vector,now(),now())",[vector])
  const immutable=async()=>(await pool.query(`SELECT id,userid,createdat,status,draftmessage,sentat,documenthash,embeddingstale,
    encode(vector_send(embedding),'hex') AS bytes FROM jobs WHERE id=$1`,[job.id])).rows[0]
  const original=await immutable(),history=(await pool.query('SELECT * FROM outreach_logs')).rows
  assert.equal((await service.fetch('alice')).duplicatesSkipped,1)
  assert.deepEqual(await immutable(),original)
  assert.deepEqual((await pool.query('SELECT * FROM outreach_logs')).rows,history)
  checks.push('Unchanged adapter/coordinator refetch preserves real job ID, creation date, document hash, application status/history and binary pgvector bytes')
  await service.fetch('bob')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jobs WHERE providerjobid='1'")).rows[0].n,2)
  await assert.rejects(service.fetch('missing-owner'),error=>error.status===401)
  checks.push('Same provider identity/URL is independently stored for two owners; nonexistent owner is rejected')
  let release,entered
  const gate=new Promise(resolve=>{release=resolve}),ready=new Promise(resolve=>{entered=resolve})
  const store=createIngestionStore(pool)
  const locked=store.withOwner('alice',async()=>{entered();await gate})
  await ready
  try {await assert.rejects(createIngestionStore(pool).withOwner('alice',()=>assert.fail()),error=>error.status===409);await store.withOwner('bob',async()=>{})}finally{release();await locked}
  await store.withOwner('alice',async()=>{})
  checks.push('Independent PostgreSQL sessions reject same-owner overlap, permit different owners and release advisory locks')
  let unblock,start
  const blocked=new Promise(resolve=>{unblock=resolve}),started=new Promise(resolve=>{start=resolve})
  const admitted=createIngestionService({pool,environment:{NODE_ENV:'production'},boards:()=>[company],retrieve:async()=>{start();await blocked;return adapter.retrieve([company])},logger:{log(){}}})
  const active=admitted.fetch('alice');await started
  try {await assert.rejects(admitted.fetch('alice'),e=>e.status===409);await assert.rejects(admitted.fetch('bob'),e=>e.status===503)}finally{unblock();await active}
  checks.push('Production coordinator enforces same-owner and process-wide admission before parallel ingestion')
  payload={jobs:[raw(2),{id:3,title:null}],meta:{total:99}}
  await service.fetch('alice')
  assert.equal(snapshots[0].lifecycleAuthoritative,false)
  assert.deepEqual(await immutable(),original)
  const failed=createIngestionService({pool,boards:()=>[company],retrieve:createGreenhouse({request:async()=>new Response('',{status:503})}).retrieve,logger:{log(){}}})
  assert.equal((await failed.fetch('alice')).status,'failed')
  assert.deepEqual(await immutable(),original)
  const beforeCount=(await pool.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n
  payload={jobs:[raw(1),raw(4)]}
  const badStore={withOwner:(owner,work)=>store.withOwner(owner,session=>work({...session,save:async()=>{throw Error('synthetic storage failure')}}))}
  const storageFailure=createIngestionService({store:badStore,boards:()=>[company],retrieve:adapter.retrieve,logger:{log(){}},onSnapshot:value=>{snapshots=value}})
  await assert.rejects(storageFailure.fetch('alice'),e=>e.status===503)
  assert.equal(snapshots[0].storageFailure,true);assert.equal(snapshots[0].lifecycleAuthoritative,false)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n,beforeCount)
  assert.deepEqual(await immutable(),original)
  assert.deepEqual((await pool.query('SELECT * FROM outreach_logs')).rows,history)
  checks.push('Incomplete, failed and storage-failed snapshots cannot delete jobs or change application history/status; no lifecycle reconciliation exists')
  const binary=(await pool.query("SELECT encode(vector_send(embedding),'hex') AS bytes FROM resumes WHERE id='resume'")).rows[0].bytes
  assert.equal(binary,original.bytes)
  return {passed:true,checks,liveProviderCalls:0}
 }finally{await pool.end()}
}
