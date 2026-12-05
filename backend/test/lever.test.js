import test from 'node:test'
import assert from 'node:assert/strict'
import {createLever,canonicalLeverBoard,parseLeverUrl,normalizeLever} from '../src/services/lever.js'
import {createProviderRegistry} from '../src/services/providers.js'
import {createProviderTransport,validateEndpoint,vettedLookup} from '../src/services/providerTransport.js'
const source={region:'global',token:'offline',name:'Offline label'}
const raw=(id='job-1',extra={})=>({id,text:'Backend Engineer',categories:{location:'Bengaluru, India',commitment:'Full-time',department:'Engineering',team:'Platform'},descriptionPlain:'Build Python APIs.',hostedUrl:`https://jobs.lever.co/offline/${id}`,applyUrl:`https://jobs.lever.co/offline/${id}/apply`,...extra})
const feed=(items,status=200,headers={})=>Response.json(items,{status,headers})
const isolated=()=>{let value=0;return {get:()=>value,set:n=>{value=n}}}
const adapter=(request,options={})=>createLever({request,cooldown:isolated(),...options})
const retrieve=async(request,options={})=>(await adapter(request,options).retrieve([source]))[0]

test('Lever parses exact global/EU boards with region-separated canonical identity',()=>{
 assert.deepEqual(parseLeverUrl('https://jobs.lever.co/offline/'),{provider:'lever',region:'global',token:'offline',key:'lever:global:offline'})
 assert.equal(parseLeverUrl('https://jobs.eu.lever.co/offline').key,'lever:eu:offline')
 assert.notEqual(canonicalLeverBoard(source).key,canonicalLeverBoard({...source,region:'eu'}).key)
 assert.throws(()=>canonicalLeverBoard({region:'global'}));assert.throws(()=>canonicalLeverBoard({...source,region:'__proto__'}))
})
test('Lever rejects unsupported, confused, credentialed, encoded and traversing URLs',()=>{
 for(const value of [null,1,'http://jobs.lever.co/offline','https://jobs.lever.co.evil.test/offline','https://jobs.lever.co@evil.test/offline','https://user@jobs.lever.co/offline','https://jobs.lever.co:443/offline','https://api.lever.co/offline','https://jobs.lever.co/%2foffline','https://jobs.lever.co/%252f','https://jobs.lever.co/../offline','https://jobs.lever.co/a/./offline','https://jobs.lever.co/offline/job-1','https://jobs.lever.co/offline?x=1','https://jobs.lever.co/offline#x','https://jobs.lever.co/a\\offline','https://example.com/careers'])assert.equal(parseLeverUrl(value),null,String(value))
})
test('Lever transport accepts only internally constructed regional endpoints',async()=>{
 let calls=0;const transport=createProviderTransport({provider:'lever',region:'eu',request:async()=>{calls++;return feed([])}})
 const endpoint='https://api.eu.lever.co/v0/postings/offline?mode=json&skip=0&limit=100'
 assert.equal(validateEndpoint('lever',endpoint,'eu').hostname,'api.eu.lever.co')
 for(const value of [endpoint.replace('api.eu.','api.'),endpoint.replace('https:','http:'),endpoint.replace('api.eu.lever.co','127.0.0.1'),endpoint.replace('api.eu.lever.co','169.254.169.254'),endpoint+'&url=http://localhost',endpoint.replace('skip=0','skip=2000'),endpoint.replace('offline','%2foffline'),endpoint.replace('offline','a/../offline'),endpoint.replace('limit=100','limit=101')])await assert.rejects(transport.json(value))
 assert.equal(calls,0);await transport.json(endpoint);assert.equal(calls,1)
})
test('Lever retains shared fail-closed DNS policy and rejects redirects and HTML',async()=>{
 for(const addresses of [[{address:'127.0.0.1',family:4}],[{address:'::1',family:6}],[{address:'8.8.8.8',family:4},{address:'169.254.169.254',family:4}]])await new Promise(resolve=>vettedLookup((host,opts,cb)=>cb(null,addresses))('api.lever.co',{},error=>{assert.ok(error);resolve()}))
 for(const response of [()=>new Response('',{status:302,headers:{Location:'http://localhost'}}),()=>new Response('<html>',{headers:{'content-type':'text/html'}})])assert.equal((await retrieve(async()=>response())).status,'failed')
})
test('valid empty Lever feeds validate a board without lifecycle authority',async()=>{
 const result=await adapter(async()=>feed([])).validateBoard(source)
 assert.equal(result.status,'empty');assert.equal(result.snapshot.enumerationComplete,true);assert.equal(result.snapshot.identityComplete,true)
 assert.equal(result.snapshot.lifecycleAuthoritative,false);assert.equal(result.snapshot.pages,1);assert.equal(result.snapshot.terminal,true)
 assert.equal(result.boardIdentity,'lever:global:offline');assert.equal(result.region,'global');assert.deepEqual(result.snapshot.consistencyWarnings,['NON_ATOMIC_PAGINATION'])
})
test('Lever retrieves 100-record pages sequentially and collects irrelevant identities',async()=>{
 const urls=[];let active=0,max=0
 const result=await retrieve(async url=>{
  active++;max=Math.max(max,active);urls.push(url);await new Promise(r=>setImmediate(r));active--
  return feed(urls.length===1?Array.from({length:100},(_,i)=>raw('p-'+i)): [raw('irrelevant',{text:'Sales Manager'})])
 })
 assert.equal(max,1);assert.ok(urls[1].includes('skip=100&limit=100'));assert.equal(result.retrieved,101);assert.equal(result.jobs.length,100)
 assert.equal(result.snapshot.identities.length,101);assert.ok(result.snapshot.identities.includes('irrelevant'));assert.equal(result.snapshot.enumerationComplete,true)
})
test('exact full final page requires terminal empty page; request exhaustion is incomplete',async()=>{
 let calls=0;const page=Array.from({length:100},(_,i)=>raw('j-'+i))
 const complete=await retrieve(async()=>feed(++calls===1?page:[]));assert.equal(calls,2);assert.equal(complete.snapshot.terminal,true)
 const bounded=await retrieve(async()=>feed(page),{maxRequests:1});assert.equal(bounded.status,'failed');assert.equal(bounded.snapshot.budgetFailure,'CAPACITY');assert.equal(bounded.snapshot.enumerationComplete,false);assert.equal(bounded.snapshot.identities.length,100)
})
test('duplicate IDs are suppressed and warned; repeated pages halt without authority',async()=>{
 const duplicate=await retrieve(async()=>feed([raw(),raw()]))
 assert.equal(duplicate.jobs.length,1);assert.equal(duplicate.snapshot.duplicateIdentities,1);assert.equal(duplicate.snapshot.enumerationComplete,true)
 assert.ok(duplicate.snapshot.consistencyWarnings.includes('DUPLICATE_IDENTITIES'));assert.equal(duplicate.snapshot.lifecycleAuthoritative,false)
 let calls=0;const repeated=await retrieve(async()=>{calls++;return feed(Array.from({length:100},(_,i)=>raw('r-'+i)))})
 assert.equal(calls,2);assert.equal(repeated.status,'failed');assert.ok(repeated.snapshot.consistencyWarnings.includes('REPEATED_PAGE'))
})
test('malformed identities and records are separate from enumeration completeness',async()=>{
 const result=await retrieve(async()=>feed([raw('good'),raw('bad',{text:null}),{id:17},null]))
 assert.equal(result.snapshot.enumerationComplete,true);assert.equal(result.snapshot.identityComplete,false);assert.equal(result.invalid,3)
 assert.deepEqual(result.snapshot.identities,['good','bad']);assert.equal(result.jobs.length,1);assert.equal(result.snapshot.lifecycleAuthoritative,false)
})
test('invalid envelopes, overlarge pages and source configurations fail safely',async()=>{
 for(const payload of [{jobs:[]},null,'bad',Array.from({length:101},()=>raw())])assert.equal((await retrieve(async()=>feed(payload))).error.code,'INVALID_RESPONSE')
 for(const opts of [{maxRequests:21},{maxDurationMs:0},{maxSourceBytes:-1},{maxRetainedChars:0},{region:'eu',maxBytes:0}])assert.throws(()=>adapter(async()=>feed([]),opts))
 assert.equal((await adapter(async()=>{throw Error('must not fetch')}).retrieve([{...source,token:'../x'}]))[0].error.code,'INVALID_RESPONSE')
})
test('description normalization preserves named lists, closing and salary sections without repeated opening',()=>{
 const job=normalizeLever(raw('j',{openingPlain:'Opening only',descriptionPlain:'Opening only\nBody C++ <vector>',descriptionBodyPlain:'Body C++ <vector>',lists:[{text:'Required qualifications',content:'<ul><li>Python</li><li>SQL</li></ul>'},{text:'Responsibilities',content:'<p>Build APIs.</p>'}],salaryDescriptionPlain:'Pay depends on experience.',additionalPlain:'Closing section.'}),source)
 assert.equal(job.description.split('Opening only').length-1,1);assert.ok(job.description.includes('C++ <vector>'))
 for(const value of ['Required qualifications','- Python','- SQL','Responsibilities','Pay depends on experience.','Closing section.'])assert.ok(job.description.includes(value),value)
 const html=normalizeLever(raw('h',{descriptionPlain:undefined,opening:'<p>Opening</p>',descriptionBody:'<p>Body &amp; C++</p><script>STEAL()</script><style>bad</style>',additional:'<p>End</p>'}),source)
 assert.match(html.description,/Opening\n\nBody & C\+\+\n\nEnd/);assert.doesNotMatch(html.description,/STEAL|bad/)
})
test('bounded descriptions reject truncation and unknown metadata is never invented',()=>{
 assert.throws(()=>normalizeLever(raw('j',{descriptionPlain:'x'.repeat(256*1024+1)}),source))
 const job=normalizeLever(raw('j',{categories:{},workplaceType:'teleport',country:null,hostedUrl:undefined,applyUrl:undefined}),{region:'global',token:'offline'})
 assert.equal(job.company,null);assert.deepEqual(job.employer,{name:null,provenance:'unknown'});assert.equal(job.postedAt,null);assert.equal(job.providerUpdatedAt,null)
 assert.equal(job.location,'');assert.equal(job.locationMetadata.primary,null);assert.equal(job.locationMetadata.workplaceType,'unknown');assert.equal(job.employmentType,'unknown');assert.equal(job.applicationUrl,null)
 assert.equal(job.experienceLevel,'unknown');assert.equal(job.locationEligibility,'unknown')
})
test('primary/secondary locations, country and workplace remain distinct and India eligibility conservative',()=>{
 const multi=normalizeLever(raw('j',{categories:{location:'London, UK',allLocations:['London, UK','Bengaluru, India','Bengaluru, India']},country:'GB',workplaceType:'hybrid'}),source)
 assert.equal(multi.locationMetadata.primary,'London, UK');assert.deepEqual(multi.locationMetadata.secondary,['Bengaluru, India']);assert.equal(multi.locationMetadata.country,'GB');assert.equal(multi.locationEligibility,'india')
 for(const [categories,country,descriptionPlain,expected] of [[{location:'Remote'},null,'Build APIs','unknown'],[{location:'Remote'},'US','Build APIs','other'],[{location:'Remote'},'IN','Build APIs','india_remote'],[{location:'Remote'},null,'Remote within India. Build APIs.','india_remote'],[{location:'Remote'},null,'Not hiring in India.','other']])assert.equal(normalizeLever(raw('j',{categories,country,descriptionPlain,workplaceType:'remote'}),source).locationEligibility,expected)
})
test('commitment mapping keeps unsupported commitments unknown',()=>{
 for(const [commitment,expected] of [['Full-time','full_time'],['Part-time','part_time'],['Intern','internship'],['Contract','contract'],['Temporary','temporary'],['Freelance','unknown'],['','unknown']])assert.equal(normalizeLever(raw('j',{categories:{commitment}}),source).employmentType,expected)
})
test('hosted/app URLs preserve distinct original queries and reject foreign or cross-region links',()=>{
 const job=normalizeLever(raw('j',{hostedUrl:'https://jobs.lever.co/offline/j?source=one',applyUrl:'https://jobs.lever.co/offline/j/apply?source=two'}),source)
 assert.equal(job.hostedUrl,'https://jobs.lever.co/offline/j?source=one');assert.equal(job.applicationUrl,'https://jobs.lever.co/offline/j/apply?source=two')
 assert.equal(job.employer.provenance,'configured_label');assert.notEqual(job.company,source.token)
 for(const applyUrl of ['https://evil.test/offline/j/apply','https://jobs.eu.lever.co/offline/j/apply','https://jobs.lever.co/offline/other/apply','http://jobs.lever.co/offline/j/apply'])assert.throws(()=>normalizeLever(raw('j',{applyUrl}),source))
 const eu=normalizeLever(raw('j',{hostedUrl:'https://jobs.eu.lever.co/offline/j',applyUrl:'https://jobs.eu.lever.co/offline/j/apply'}),{...source,region:'eu'})
 assert.equal(eu.boardIdentity,'lever:eu:offline');assert.equal(eu.providerJobId,'j')
})
test('normalized documents have deterministic fingerprints without mutating raw input',()=>{
 const input=raw(),before=structuredClone(input),a=normalizeLever(input,source),b=normalizeLever(input,source)
 assert.equal(a.documentHash,b.documentHash);assert.deepEqual(input,before)
 assert.notEqual(a.documentHash,normalizeLever(raw('job-1',{descriptionPlain:'Changed content'}),source).documentHash)
})
test('later-page transient failure retains identity evidence and isolates following sources',async()=>{
 let calls=0;const results=await adapter(async()=>++calls===1?feed(Array.from({length:100},(_,i)=>raw('p-'+i))):calls===2?feed({},503):feed([])).retrieve([source,{...source,token:'next'}])
 assert.equal(results[0].status,'failed');assert.equal(results[0].snapshot.pages,1);assert.equal(results[0].snapshot.identities.length,100);assert.equal(results[0].snapshot.enumerationComplete,false);assert.deepEqual(results[0].jobs,[])
 assert.equal(results[1].status,'empty')
})
test('Lever regional Retry-After cooldowns are shared within region and independent of Greenhouse',async()=>{
 let calls=0,clock=1000
 const request=async()=>{calls++;return feed({},429,{'retry-after':'2'})}
 const a=createLever({request,now:()=>clock}),b=createLever({request,now:()=>clock})
 assert.equal((await a.retrieve([source]))[0].error.code,'RATE_LIMITED')
 await b.retrieve([source]);assert.equal(calls,1)
 await b.retrieve([{...source,region:'eu'}]);assert.equal(calls,2)
 const gh=createProviderTransport({request:async()=>feed({jobs:[]}),now:()=>clock})
 await gh.json('https://boards-api.greenhouse.io/v1/boards/offline/jobs?content=true')
 clock+=2001;await b.retrieve([source]);assert.equal(calls,3)
 // Reset fake-clock cooldown entries before other tests/process reuse.
 clock+=5000
})
test('source bytes, retained documents, duration and per-request timeouts are bounded',async()=>{
 const oversized=await retrieve(async()=>feed([raw()]),{maxSourceBytes:10});assert.equal(oversized.error.code,'TOO_LARGE')
 const retained=await retrieve(async()=>feed([raw()]),{maxRetainedChars:1});assert.equal(retained.snapshot.budgetFailure,'CAPACITY')
 const stalled=await retrieve(async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('private timeout details')),{once:true})),{timeoutMs:10})
 assert.equal(stalled.error.code,'TIMEOUT');assert.doesNotMatch(stalled.error.message,/private/)
 let clock=0,calls=0
 const duration=await retrieve(async()=>{calls++;clock=100;return feed([raw()])},{now:()=>clock,maxDurationMs:50})
 assert.equal(calls,1);assert.equal(duration.snapshot.budgetFailure,'DURATION');assert.equal(duration.snapshot.enumerationComplete,false)
})
test('real source deadline aborts an in-flight request without waiting for request timeout',async()=>{
 const started=performance.now()
 const result=await retrieve(async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('abort')),{once:true})),{maxDurationMs:20,timeoutMs:15000})
 assert.equal(result.error.code,'TIMEOUT');assert.equal(result.snapshot.budgetFailure,'DURATION');assert.ok(performance.now()-started<1000)
})
test('Lever remains unregistered and unavailable through the Greenhouse facade',()=>{
 const registry=createProviderRegistry()
 assert.deepEqual(registry.identifiers,['greenhouse']);assert.equal(registry.identify('https://jobs.lever.co/offline'),null);assert.throws(()=>registry.get('lever'))
})
test('twenty full pages exhaust enumeration budget without making request twenty-one',async()=>{
 let calls=0
 const result=await retrieve(async()=>{const page=calls++;return feed(Array.from({length:100},(_,i)=>raw('p-'+page+'-'+i)))})
 assert.equal(calls,20);assert.equal(result.snapshot.pages,20);assert.equal(result.snapshot.identities.length,2000)
 assert.equal(result.snapshot.budgetFailure,'CAPACITY');assert.equal(result.snapshot.lifecycleAuthoritative,false)
})
test('aggregate streamed-byte limits apply across pages without Content-Length',async()=>{
 const first=Array.from({length:100},(_,i)=>raw('p-'+i)),firstBytes=Buffer.byteLength(JSON.stringify(first))
 let calls=0
 const result=await retrieve(async()=>feed(++calls===1?first:[]),{maxSourceBytes:firstBytes+1})
 assert.equal(calls,2);assert.equal(result.error.code,'TOO_LARGE');assert.equal(result.snapshot.pages,1)
 assert.equal(result.snapshot.bytes,firstBytes);assert.equal(result.snapshot.truncated,true)
 const chunked=await retrieve(async()=>new Response(new ReadableStream({start(controller){controller.enqueue(Buffer.from('['));controller.enqueue(Buffer.from(' '.repeat(20)));controller.enqueue(Buffer.from(']'));controller.close()}}),{headers:{'content-type':'application/json','content-length':'1'}}),{maxSourceBytes:10})
 assert.equal(chunked.error.code,'TOO_LARGE')
})
test('403, 404 and network failures are sanitized failures rather than empty boards',async()=>{
 for(const status of [403,404,500,503]){
  const result=await retrieve(async()=>feed({private:'body'},status))
  assert.equal(result.status,'failed');assert.equal(result.error.code,'HTTP_ERROR');assert.equal(result.snapshot.enumerationComplete,false)
  assert.doesNotMatch(JSON.stringify(result),/private|body/)
 }
 const network=await retrieve(async()=>{throw Error('secret diagnostic')})
 assert.equal(network.error.code,'NETWORK');assert.doesNotMatch(JSON.stringify(network),/secret diagnostic/)
})
test('source duration cancels transport admission wait without issuing a later request',async()=>{
 const release=[]
 const blocking=createProviderTransport({request:async()=>{await new Promise(resolve=>release.push(resolve));return feed({jobs:[]})}})
 const endpoint='https://boards-api.greenhouse.io/v1/boards/offline/jobs?content=true'
 const holds=Array.from({length:3},()=>blocking.json(endpoint))
 await new Promise(resolve=>setImmediate(resolve))
 let calls=0,result
 try{result=await retrieve(async()=>{calls++;return feed([])},{maxDurationMs:20})}
 finally{for(const resolve of release)resolve();await Promise.all(holds)}
 assert.equal(result.error.code,'TIMEOUT');assert.equal(result.snapshot.budgetFailure,'DURATION');assert.equal(calls,0)
 const next=await retrieve(async()=>feed([]));assert.equal(next.status,'empty')
})
test('HTTP-date Retry-After is honored without retries and is scoped to injected regional state',async()=>{
 let calls=0,clock=Date.parse('2026-01-01T00:00:00Z')
 const cooldown=isolated(),lever=adapter(async()=>{calls++;return feed({},429,{'retry-after':'Thu, 01 Jan 2026 00:01:00 GMT'})},{cooldown,now:()=>clock})
 await lever.retrieve([source]);clock+=59000;await lever.retrieve([source]);assert.equal(calls,1)
 clock+=1001;await lever.retrieve([source]);assert.equal(calls,2)
})
test('retained normalized-job budget is shared across sources and includes metadata',async()=>{
 const size=JSON.stringify(normalizeLever(raw(),source)).length
 const result=await adapter(async()=>feed([raw()]),{maxRetainedChars:size}).retrieve([source,source])
 assert.equal(result[0].status,'success');assert.equal(result[1].status,'failed');assert.equal(result[1].snapshot.budgetFailure,'CAPACITY')
 assert.equal(result[0].jobs.length,1);assert.deepEqual(result[1].jobs,[])
})
