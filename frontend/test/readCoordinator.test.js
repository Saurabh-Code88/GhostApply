import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createReadCoordinator,retryAt,subscribe} from '../src/readCoordinator.js'
import {internshipPreferenceConflict} from '../src/profileState.js'
import {apiRequest,apiDownload,clearSessionReads} from '../src/api.js'
test('StrictMode subscribers share a read; cancelling one does not cancel another',async()=>{
 const reads=createReadCoordinator();let complete,calls=0
 const load=()=>{calls++;return new Promise(r=>complete=r)},a=new AbortController()
 const first=subscribe(reads.read('owner\n/profile',load),a.signal),second=reads.read('owner\n/profile',load)
 a.abort();await assert.rejects(first,{name:'AbortError'});complete({saved:true});assert.deepEqual(await second,{saved:true});assert.equal(calls,1)
})
test('Read caches are owner-scoped, expire and invalidate after changes',async()=>{
 let time=0,calls=0;const r=createReadCoordinator(()=>time),load=()=>++calls
 assert.equal(await r.read('a\n/facts',load,100),1);assert.equal(await r.read('a\n/facts',load,100),1)
 assert.equal(await r.read('b\n/facts',load,100),2);r.invalidate('a');assert.equal(await r.read('a\n/facts',load,100),3)
 time=101;assert.equal(await r.read('b\n/facts',load,100),4)
})
test('An in-flight old read cannot repopulate the cache after a mutation or sign-out',async()=>{
 const r=createReadCoordinator();let complete;const pending=r.read('a\n/facts',()=>new Promise(v=>complete=v));await Promise.resolve();r.invalidate('a');complete('old');await pending
 assert.equal(await r.read('a\n/facts',()=> 'new'),'new');r.clear();assert.equal(await r.read('a\n/facts',()=> 'next session'),'next session')
})
test('429 cooldown honors Retry-After and does not hammer the protected endpoint',async()=>{
 let time=1000,calls=0;const r=createReadCoordinator(()=>time),error=Object.assign(new Error('wait'),{status:429,retryAt:4000}),load=()=>{calls++;throw error}
 await assert.rejects(r.read('a\n/facts',load));time=3000;await assert.rejects(r.read('a\n/facts',load));assert.equal(calls,1)
 time=4001;assert.equal(await r.read('a\n/facts',()=> 'ready'),'ready')
 assert.equal(retryAt('12',1000),13000);assert.equal(retryAt('Thu, 01 Jan 1970 00:00:20 GMT',1000),20000)
})
test('Only an explicit false confirmed fact conflicts with internship preferences; inputs are unchanged',()=>{
 const p=Object.freeze({internshipAvailable:false}),prefs=Object.freeze({employmentTypes:Object.freeze(['internship','full_time'])})
 assert.equal(internshipPreferenceConflict(p,prefs),true);assert.equal(internshipPreferenceConflict({internshipAvailable:true},prefs),false)
 assert.equal(internshipPreferenceConflict({},prefs),false);assert.equal(internshipPreferenceConflict(p,{employmentTypes:['full_time']}),false)
 assert.equal(p.internshipAvailable,false)
})
test('Explicit repeated mutation requests also honor the protected endpoint cooldown',async()=>{
 const original=globalThis.fetch;let calls=0
 clearSessionReads();globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{code:'RATE_LIMITED',message:'Wait'}}),{status:429,headers:{'Content-Type':'application/json','Retry-After':'60'}})}
 try{
  await assert.rejects(apiRequest('/api/discovery/search',{token:'offline-test-only',method:'POST',body:{query:'test'}}),e=>e.status===429&&e.retryAt>Date.now())
  await assert.rejects(apiRequest('/api/discovery/search',{token:'offline-test-only',method:'POST',body:{query:'test'}}),e=>e.status===429)
  assert.equal(calls,1)
 }finally{globalThis.fetch=original;clearSessionReads()}
})
test('Saving a match does not refetch unchanged candidate facts; candidate saves invalidate them',async()=>{
 const original=globalThis.fetch;let candidateReads=0
 clearSessionReads();globalThis.fetch=async(path,options)=>{if(path==='/api/resumes/candidate'&&!options.method)candidateReads++;return new Response('{}',{headers:{'Content-Type':'application/json'}})}
 try{
  await apiRequest('/api/resumes/candidate',{token:'offline-test-only'})
  await apiRequest('/api/matches/test-only',{token:'offline-test-only',method:'PATCH',body:{reviewStatus:'saved'}})
  await apiRequest('/api/resumes/candidate',{token:'offline-test-only'});assert.equal(candidateReads,1)
  await apiRequest('/api/resumes/candidate',{token:'offline-test-only',method:'POST',body:{}})
  await apiRequest('/api/resumes/candidate',{token:'offline-test-only'});assert.equal(candidateReads,2)
 }finally{globalThis.fetch=original;clearSessionReads()}
})
test('Export cooldown prevents repeated downloads until Retry-After',async()=>{
 const original=globalThis.fetch;let calls=0
 clearSessionReads();globalThis.fetch=async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'60'}})}
 try{await assert.rejects(apiDownload('/api/preparation/packages/test-only/export?format=html','offline-test-only'));await assert.rejects(apiDownload('/api/preparation/packages/test-only/export?format=html','offline-test-only'));assert.equal(calls,1)}finally{globalThis.fetch=original;clearSessionReads()}
})
