import test from 'node:test'
import assert from 'node:assert/strict'
import {absenceTransition,qualifyingAbsence,lifecycleAuthority} from '../src/services/vacancyLifecycle.js'
import {createHuntProviders,standardizeFetch} from '../src/services/huntProviders.js'
import {createHuntService} from '../src/services/hunts.js'
test('absence policy requires full server authority independently of enumeration',()=>{
 const clean={enumerationComplete:true,identityComplete:true,lifecycleAuthoritative:true,consistencyWarnings:[]}
 assert.equal(qualifyingAbsence(clean),false);assert.equal(qualifyingAbsence(clean,true),true)
 for(const patch of [{enumerationComplete:false},{identityComplete:false},{lifecycleAuthoritative:false},{invalidRecords:1},{duplicateIdentities:1},{truncated:true},{storageFailure:true},{transportFailure:'NETWORK'},{budgetFailure:'TIMEOUT'},{consistencyWarnings:['NON_ATOMIC_PAGINATION']}])assert.equal(qualifyingAbsence({...clean,...patch},true),false)
 assert.deepEqual(lifecycleAuthority,{greenhouse:false,lever:false,ashby:false})
})
test('two distinct absences require 24 hours; duplicate observation never closes',()=>{
 const start=new Date('2026-01-01T00:00:00Z'),first=absenceTransition({},start,'one')
 assert.equal(first.availability,'missing');assert.equal(first.absencecount,1)
 assert.equal(absenceTransition(first,new Date('2026-01-02T00:00:00Z'),'one'),null)
 assert.equal(absenceTransition(first,new Date('2026-01-01T23:59:59Z'),'two'),null)
 assert.equal(absenceTransition(first,new Date('2026-01-02T00:00:00Z'),'two').availability,'closed')
})
test('unified contract preserves job hashes and explicitly removes adapter lifecycle claims',()=>{
 const job={providerJobId:'1',title:'Backend Engineer',description:'Source text',source:'greenhouse',documentHash:'unchanged',url:'https://example.invalid/j',company:'Fixture'}
 const result=standardizeFetch({provider:'greenhouse',region:'global',boardtoken:'fixture'},{status:'success',retrieved:2,invalid:1,jobs:[job],snapshot:{enumerationComplete:true,identityComplete:true,lifecycleAuthoritative:true,identities:['1','2']}})
 assert.equal(result.jobs[0].documentHash,'unchanged');assert.equal(result.snapshot.lifecycleAuthoritative,false);assert.equal(result.jobs[0].boardIdentity,'greenhouse:global:fixture');assert.equal(result.counts.invalid,1)
})
test('source parsing supports three providers without changing the production registry',()=>{
 const providers=createHuntProviders({request:async()=>{throw Error('no request')}})
 for(const [url,key] of [['https://jobs.lever.co/fixture','lever:global:fixture'],['https://jobs.eu.lever.co/fixture','lever:eu:fixture'],['https://jobs.ashbyhq.com/Fixture','ashby:global:Fixture'],['https://boards.greenhouse.io/fixture','greenhouse:global:fixture']])assert.equal(providers.identify(url).key,key)
 assert.throws(()=>providers.identify('https://example.com/careers'),e=>e.code==='UNSUPPORTED_SOURCE')
})
test('coordinator input forbids arbitrary execution options, duplicate selections and untrusted provenance',async()=>{
 const service=createHuntService({store:{},providers:createHuntProviders({request:async()=>{throw Error('no request')}})})
 for(const body of [{sourceIds:[],requestKey:'valid-key'},{sourceIds:['a','a'],requestKey:'valid-key'},{sourceIds:Array.from({length:9},(_,i)=>String(i)),requestKey:'valid-key'},{requestKey:'x'},{requestKey:'valid-key',provider:'lever'}])await assert.rejects(service.create('owner',body),e=>e.code==='INVALID_INPUT')
 await assert.rejects(service.add('owner',{url:'https://jobs.lever.co/fixture',provenance:'verified'}),e=>e.code==='INVALID_INPUT')
 await assert.rejects(service.patch('owner','id',{enabled:'false'}),e=>e.code==='INVALID_INPUT')
 await service.close()
})
test('coordinator cancellation propagates through adapter source signal to HTTP transport',async()=>{
 let entered;const ready=new Promise(resolve=>entered=resolve),controller=new AbortController()
 const providers=createHuntProviders({request:async(url,{signal})=>{entered();return new Promise((resolve,reject)=>{if(signal.aborted)reject(Error('abort'));else signal.addEventListener('abort',()=>reject(Error('abort')),{once:true})})}})
 const fetching=providers.retrieve({provider:'lever',region:'global',boardtoken:'fixture'},{signal:controller.signal})
 await ready;controller.abort();const result=await fetching
 assert.equal(result.status,'failed');assert.equal(result.error.code,'TIMEOUT');assert.equal(result.snapshot.lifecycleAuthoritative,false)
})
test('unified source budget also bounds validation and providers without a pagination deadline',async()=>{
 const providers=createHuntProviders({maxDurationMs:20,request:async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('budget')),{once:true}))})
 const result=await providers.retrieve({provider:'greenhouse',region:'global',boardtoken:'fixture'})
 assert.equal(result.status,'failed');assert.equal(result.snapshot.budgetFailure,'DURATION');assert.deepEqual(result.jobs,[])
})
