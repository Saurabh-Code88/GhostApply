import test from 'node:test'
import assert from 'node:assert/strict'
import {createProviderRegistry} from '../src/services/providers.js'
import {createGreenhouse,normalizeGreenhouse} from '../src/services/greenhouse.js'
import {normalizeJob} from '../src/utils/jobDocument.js'
import {createProviderTransport,publicAddress,validateEndpoint,vettedLookup} from '../src/services/providerTransport.js'
import {createIngestionService} from '../src/services/ingestion.js'
const company={name:'Offline',token:'offline'}
const raw=(id=1,extra={})=>({id,title:'Backend Engineer',content:'<p>Build APIs in India</p>',location:{name:'India'},absolute_url:`https://example.invalid/${id}?utm_source=x#apply`,...extra})
const endpoint='https://boards-api.greenhouse.io/v1/boards/offline/jobs?content=true'
test('registry identifies only supported exact board URLs and canonical identities',()=>{
  const registry=createProviderRegistry()
  assert.deepEqual(registry.identifiers,['greenhouse'])
  assert.equal(registry.identify('https://job-boards.greenhouse.io/offline').key,'greenhouse:global:offline')
  assert.equal(registry.identify('https://boards.greenhouse.io/offline/').token,'offline')
  for(const url of ['https://jobs.lever.co/offline','https://jobs.ashbyhq.com/offline','https://example.com/careers','http://boards.greenhouse.io/offline','https://boards.greenhouse.io.evil.test/offline','https://user@boards.greenhouse.io/offline','https://boards.greenhouse.io/%2fprivate','https://boards.greenhouse.io/../private','https://boards.greenhouse.io/offline/jobs/1'])assert.equal(registry.identify(url),null,url)
  assert.throws(()=>registry.get('lever'));assert.throws(()=>registry.get('__proto__'))
})
test('transport rejects endpoint injection before making a request',async()=>{
  let calls=0
  const transport=createProviderTransport({request:async()=>{calls++;return Response.json({})}})
  for(const url of ['http://boards-api.greenhouse.io/v1/boards/offline/jobs?content=true','https://127.0.0.1/v1/boards/offline/jobs?content=true','https://169.254.169.254/latest/meta-data','https://boards-api.greenhouse.io.evil.test/v1/boards/offline/jobs?content=true',endpoint+'&url=http://localhost',endpoint.replace('offline','%2fprivate'),endpoint.replace('https://','https://user@')])await assert.rejects(transport.json(url))
  assert.equal(calls,0);assert.equal(validateEndpoint('greenhouse',endpoint).hostname,'boards-api.greenhouse.io')
})
test('network address policy rejects private, special and metadata destinations',()=>{
  for(const address of ['127.0.0.1','10.1.1.1','172.16.0.1','192.168.0.1','169.254.169.254','100.100.100.200','0.0.0.0','198.18.0.1','192.0.2.1','224.0.0.1','::1','::ffff:127.0.0.1','fe80::1','fc00::1'])assert.equal(publicAddress(address),false,address)
  assert.equal(publicAddress('8.8.8.8'),true)
})
test('socket lookup pins vetted results and rejects mixed public/private DNS answers',async()=>{
  let calls=0
  const resolve=addresses=>new Promise(resolve=>vettedLookup((host,options,done)=>{calls++;assert.equal(options.all,true);done(null,addresses)})('boards-api.greenhouse.io',{all:true},(error,values)=>resolve({error,values})))
  const addresses=[{address:'8.8.8.8',family:4}]
  assert.deepEqual((await resolve(addresses)).values,addresses)
  assert.equal((await resolve([...addresses,{address:'127.0.0.1',family:4}])).error.code,'NETWORK')
  assert.equal(calls,2)
})
test('redirects, streamed byte limits and invalid envelopes fail without leaking bodies',async()=>{
  for(const request of [async()=>new Response('private',{status:302,headers:{location:'http://169.254.169.254'}}),async()=>new Response('private',{headers:{'content-type':'application/json'}}),async()=>Response.json({jobs:'private'})]){
    const [board]=await createGreenhouse({request}).retrieve([company])
    assert.equal(board.status,'failed');assert.equal(board.snapshot.lifecycleAuthoritative,false);assert.ok(!JSON.stringify(board).includes('private'))
  }
  await assert.rejects(createProviderTransport({maxBytes:8,request:async()=>new Response('123456789',{headers:{'content-type':'application/json'}})}).json(endpoint),{code:'TOO_LARGE'})
})
test('snapshot collects all identities before relevance filtering and validates totals',async()=>{
  const request=async()=>Response.json({jobs:[raw(),raw(2,{title:'Account Executive'}),raw(3,{content:null}),raw(1)],meta:{total:5}})
  const [board]=await createGreenhouse({request}).retrieve([company])
  assert.deepEqual(board.snapshot.identities,['1','2','3'])
  assert.equal(board.jobs.length,2);assert.equal(board.invalid,1);assert.equal(board.snapshot.identityComplete,true)
  assert.equal(board.snapshot.enumerationComplete,false);assert.equal(board.snapshot.lifecycleAuthoritative,false)
  assert.deepEqual(board.snapshot.consistencyWarnings,['INVALID_RECORDS','DUPLICATE_IDENTITIES','REPORTED_TOTAL_MISMATCH'])
})
test('empty complete feeds and malformed identities have explicit independent evidence',async()=>{
  const [empty]=await createGreenhouse({request:async()=>Response.json({jobs:[],meta:{total:0}})}).retrieve([company])
  assert.equal(empty.status,'empty');assert.equal(empty.snapshot.lifecycleAuthoritative,true)
  const [bad]=await createGreenhouse({request:async()=>Response.json({jobs:[raw(-1)]})}).retrieve([company])
  assert.equal(bad.snapshot.identityComplete,false);assert.equal(bad.snapshot.lifecycleAuthoritative,false)
})
test('internal normalization preserves every v3 field and exact original URLs separately',()=>{
  const input=raw(),old=normalizeJob(input,company),job=normalizeGreenhouse(input,company)
  for(const key of Object.keys(old))assert.deepEqual(job[key],old[key],key)
  assert.equal(job.applicationUrl,input.absolute_url);assert.equal(job.hostedUrl,input.absolute_url)
  assert.equal(job.documentHash,old.documentHash);assert.equal(job.locationMetadata.workplaceType,'unknown')
})
test('storage failure invalidates snapshot authority without exposing internal contract in API summary',async()=>{
  let snapshots
  const adapter=createGreenhouse({request:async()=>Response.json({jobs:[raw()]})})
  const service=createIngestionService({boards:()=>[company],retrieve:adapter.retrieve,logger:{log(){}},onSnapshot:value=>{snapshots=value},store:{withOwner:async(owner,work)=>work({save:async()=>{throw Error('private')}})}})
  await assert.rejects(service.fetch('alice'),error=>{assert.equal(error.summary.status,'failed');assert.ok(!JSON.stringify(error.summary).includes('snapshot'));return true})
  assert.equal(snapshots[0].storageFailure,true);assert.equal(snapshots[0].lifecycleAuthoritative,false)
})
test('budget exhaustion and independent board failures never authorize lifecycle conclusions',async()=>{
  const adapter=createGreenhouse({maxRetainedChars:1,request:async()=>Response.json({jobs:[raw()]})})
  const [board]=await adapter.retrieve([company]);assert.equal(board.error.code,'CAPACITY');assert.equal(board.snapshot.truncated,true);assert.equal(board.snapshot.lifecycleAuthoritative,false)
  const partial=createGreenhouse({request:async url=>url.includes('/offline/')?Response.json({jobs:[raw()]}):new Response('',{status:503})})
  const results=await partial.retrieve([company,{name:'Failed',token:'failed'}])
  assert.equal(results[0].snapshot.lifecycleAuthoritative,true);assert.equal(results[1].snapshot.lifecycleAuthoritative,false)
})
test('real coordinator projects the existing public summary and preserves idempotent owner storage',async()=>{
  const rows=new Map(),snapshots=[]
  const adapter=createGreenhouse({request:async()=>Response.json({jobs:[raw()]})})
  const store={withOwner:async(owner,work)=>work({save:async(job)=>{
    const key=JSON.stringify([owner,job.source,job.boardToken,job.providerJobId])
    const old=rows.get(key)
    if(old){assert.equal(old.documentHash,job.documentHash);return 'duplicate'}
    rows.set(key,{id:key,documentHash:job.documentHash,embedding:Buffer.from([1,2,3]),status:'SELECTED',createdAt:'original'})
    return 'inserted'
  },complete:async()=>{}})}
  const service=createIngestionService({boards:()=>[company],retrieve:adapter.retrieve,store,logger:{log(){}},onSnapshot:value=>snapshots.push(value)})
  const first=await service.fetch('alice'),before=JSON.stringify([...rows])
  const second=await service.fetch('alice')
  assert.equal(JSON.stringify([...rows]),before);assert.equal(second.newJobsInserted,0);assert.equal(second.duplicatesSkipped,1)
  assert.equal(first.newJobsInserted,1)
  assert.deepEqual(Object.keys(first.companies[0]).sort(),['company','coverage','invalid','relevant','retrieved','status','token'])
  assert.ok(!JSON.stringify(first).includes('snapshot'));assert.ok(!JSON.stringify(first).includes('boardIdentity'))
  await service.fetch('bob');assert.equal(rows.size,2);assert.equal(snapshots.length,3)
})
