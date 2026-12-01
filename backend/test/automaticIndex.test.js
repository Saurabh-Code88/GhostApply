import test from 'node:test'
import assert from 'node:assert/strict'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {embeddingWork} from '../src/services/embeddingWork.js'
import {ragConfig} from '../src/config/rag.js'
import express from 'express'
import {createJobsRouter} from '../src/routes/jobs.js'
const logger={log(){},warn(){}},config=ragConfig({RAG_CHUNK_TOKENS:'64',RAG_OVERLAP_TOKENS:'8',RAG_EMBEDDING_BATCH_SIZE:'1'})
const vector=[1,...Array(383).fill(0)]
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const delay=ms=>new Promise(r=>setTimeout(r,ms))
test('successful fetch wakes indexing without waiting for embeddings; failed boards do not wake it',async()=>{
 let wakes=0,success=true
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={userId:'alice'};next()})
 const never=deferred()
 app.use(createJobsRouter({}, {ingestion:{fetch:async owner=>{assert.equal(owner,'alice');return {status:success?'success':'failed',companiesSucceeded:success?1:0,newJobsInserted:1}}},indexWorker:{wake(){wakes++;return never.promise}},fetchLimits:{maximum:10}}))
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 try{
  const url='http://127.0.0.1:'+server.address().port+'/fetch'
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(2000)})
  assert.equal(response.status,200);assert.equal((await response.json()).summary.newJobsInserted,1);assert.equal(wakes,1)
  success=false;assert.equal((await fetch(url,{method:'POST'})).status,503);assert.equal(wakes,1)
 }finally{never.resolve();await new Promise(r=>server.close(r))}
})
test('foreground inference wins the next turn; background queue and active calls stay bounded',async()=>{
 const first=deferred(),entered=deferred(),order=[]
 const a=embeddingWork(async()=>{order.push('background-1');entered.resolve();await first.promise},true)
 await entered.promise
 const b=embeddingWork(async()=>order.push('background-2'),true)
 await assert.rejects(embeddingWork(async()=>{},true),e=>e.code==='RAG_BUSY')
 const search=embeddingWork(async()=>order.push('search'))
 first.resolve();await Promise.all([a,b,search])
 assert.deepEqual(order,['background-1','search','background-2'])
})
function fixture(overrides={}){
 let pending=true,published=0,attempts=0,candidates=0,records=[]
 const status=async()=>({availableDocuments:1,indexedDocuments:pending?0:1,pendingDocuments:pending?1:0,ready:!pending,validChunks:pending?0:1})
 const queue={next:async()=>{attempts++;return pending?'alice':null},candidates:async()=>{candidates++;return pending?['one']:[]},record:async(owner,result)=>{records.push(result)},failures:async()=>({failed:0,cooling:0}),...overrides.queue}
 const session={status,candidates:async()=>assert.fail('Must use bounded queue selection'),load:async()=>({description:overrides.description||'Python SQL backend APIs',snapshot:'snapshot',ready:false}),reusable:async()=>[],publish:async()=>{published++;pending=false;return true}}
 const store={withOwner:async(owner,fn)=>{assert.equal(owner,'alice');return fn(session)}}
 const embeddings={tokenizer:async()=>({encode:text=>text.split(/\s+/).map(()=>1)}),embedBatch:async texts=>{assert.ok(texts.length<=1);return texts.map(()=>vector)},...overrides.embeddings}
 const worker=createAutomaticIndexer({pool:{},config,queue,store,embeddings,logger,intervalMs:3600000,cooldownMs:30})
 return {worker,status,records,published:()=>published,attempts:()=>attempts,candidates:()=>candidates}
}
test('startup discovers durable pending work without a wake or in-memory owner queue',async()=>{
 const f=fixture();f.worker.start()
 try{for(let i=0;i<40&&!f.published();i++)await delay(5);assert.equal(f.published(),1);assert.equal(f.candidates(),1)}finally{await f.worker.close()}
})
test('duplicate scheduling and overlapping ticks process only one bounded document',async()=>{
 const entered=deferred(),finish=deferred()
 const f=fixture({embeddings:{embedBatch:async()=>{entered.resolve();await finish.promise;return [vector]}}})
 f.worker.start();const running=f.worker.tick();await entered.promise
 f.worker.wake();f.worker.wake();await Promise.all([f.worker.tick(),f.worker.tick()])
 assert.equal(f.candidates(),1);finish.resolve();await running;await f.worker.close();assert.equal(f.published(),1)
})
test('database outage backs off and close cancels recovery timers',async()=>{
 let queries=0
 const f=fixture({queue:{next:async()=>{queries++;throw new Error('private database details')}}})
 f.worker.start();await f.worker.tick();await f.worker.tick();assert.equal(queries,1)
 await f.worker.close();await delay(40);await f.worker.tick();assert.equal(queries,1)
})
test('shutdown drains current inference, stops before the next batch and does not publish partial chunks',async()=>{
 const entered=deferred(),finish=deferred();let calls=0
 const f=fixture({description:Array.from({length:300},(_,i)=>'word'+i).join(' '),embeddings:{embedBatch:async()=>{calls++;entered.resolve();await finish.promise;return [vector]}}})
 f.worker.start();const running=f.worker.tick();await entered.promise
 let closed=false;const closing=f.worker.close().then(()=>{closed=true})
 await delay(5);assert.equal(closed,false);finish.resolve();await Promise.all([running,closing])
 assert.equal(calls,1);assert.equal(f.published(),0);assert.equal(f.records[0].error.code,'RAG_BUSY')
})
test('status is tenant scoped, reports partial searchable coverage and missing migration safely',async()=>{
 let seen
 const f=fixture({queue:{failures:async owner=>{seen=owner;return {failed:1,cooling:0}}}})
 const base={availableDocuments:3,indexedDocuments:2,pendingDocuments:1,ready:false}
 const status=await f.worker.status('bob',base);assert.equal(seen,'bob');assert.equal(status.indexingState,'partially_searchable');assert.equal(status.failuresTracked,true)
 const missing=fixture({queue:{failures:async()=>{throw new Error('private SQL')}}})
 const result=await missing.worker.status('alice',base);assert.equal(result.indexingState,'temporarily_unavailable');assert.equal(JSON.stringify(result).includes('private'),false)
})
