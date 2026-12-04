import test from 'node:test'
import assert from 'node:assert/strict'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {createApp} from '../src/app.js'
import {runtimeConfig} from '../src/config/runtime.js'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const until=async predicate=>{for(let i=0;i<200&&!predicate();i++)await delay(10);assert.ok(predicate())}
const env={JWT_SECRET:'A9vK2qR7mX4pL8sN6cT3wY5hB1dF0zJu',HEALTHCHECK_MODE:'liveness'}
test('Render health is explicitly liveness and never wakes a suspended database',async t=>{
 let probes=0
 const app=createApp({env,prisma:{},pool:{},getDBHealth:async()=>{probes++;throw Error('Must not probe')}})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}))
 const r=await fetch('http://127.0.0.1:'+server.address().port+'/health')
 assert.equal(r.status,200);assert.equal((await r.json()).database,'not_probed');assert.equal(probes,0)
})
test('on-demand worker stops empty scans, wakes and recovers durable retry deadlines',async()=>{
 let scans=0,retries=0
 const queue={next:async()=>{scans++;return null},retryDelay:async()=>++retries===1?15:null}
 const worker=createAutomaticIndexer({pool:{},store:{},queue,embeddings:{},onDemand:true,intervalMs:2})
 worker.start();await until(()=>scans===2)
 await delay(30);assert.equal(scans,2)
 worker.wake();await until(()=>scans===3)
 await worker.close();worker.wake();await delay(20);assert.equal(scans,3)
})
test('on-demand wake during an empty scan is retained',async()=>{
 let release,scans=0
 const hold=new Promise(r=>release=r)
 const queue={next:async()=>{scans++;if(scans===1)await hold;return null},retryDelay:async()=>null}
 const worker=createAutomaticIndexer({pool:{},store:{},queue,embeddings:{},onDemand:true})
 worker.start();await until(()=>scans===1);worker.wake();release();await until(()=>scans===2)
 assert.equal(scans,2);await worker.close()
})
test('a fetch wake during retry-deadline lookup cannot be overwritten by a future retry',async()=>{
 let release,scans=0,lookups=0
 const hold=new Promise(r=>release=r)
 const queue={next:async()=>{scans++;return null},retryDelay:async()=>{if(++lookups===1){await hold;return 3600000}return null}}
 const worker=createAutomaticIndexer({pool:{},store:{},queue,embeddings:{},onDemand:true})
 worker.start();await until(()=>lookups===1);worker.wake();release();await until(()=>scans>=2)
 await delay(30);const before=scans;worker.wake();await until(()=>scans>before);await worker.close()
})
test('deployment operation modes reject unknown values',()=>{
 for(const patch of [{RAG_IDLE_MODE:'never'},{HEALTHCHECK_MODE:'pretend'}])assert.throws(()=>runtimeConfig({...env,...patch}),e=>e.code==='CONFIGURATION_INVALID')
 assert.equal(runtimeConfig({...env,RAG_IDLE_MODE:'on_demand'}).onDemandIndexing,true)
})
test('production refuses Neon transaction-pooled endpoints required by session locks',()=>{
 const production={...env,NODE_ENV:'production',FRONTEND_URL:'https://app.example.invalid',DATABASE_URL:'postgresql://synthetic:fixture@ep-example-pooler.us-east-2.aws.neon.tech/db?sslmode=require&sslaccept=strict&connection_limit=2&pool_timeout=10'}
 assert.throws(()=>runtimeConfig(production),e=>e.code==='CONFIGURATION_INVALID')
 assert.doesNotThrow(()=>runtimeConfig({...production,DATABASE_URL:production.DATABASE_URL.replace('-pooler.','.')}))
})
