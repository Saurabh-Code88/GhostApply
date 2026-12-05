import test from 'node:test'
import assert from 'node:assert/strict'
import {createAshby,parseAshbyUrl,canonicalAshbyBoard,normalizeAshby} from '../src/services/ashby.js'
import {createProviderTransport,validateEndpoint,vettedLookup} from '../src/services/providerTransport.js'
import {createProviderRegistry} from '../src/services/providers.js'
const source={token:'Offline',name:'Offline label'}
const raw=(id='post-1',extra={})=>({id,title:'Backend Engineer',isListed:true,location:'Bengaluru, India',workplaceType:'OnSite',isRemote:false,employmentType:'FullTime',department:'Engineering',team:'Platform',descriptionPlain:'Build C++ <vector> and Python APIs.\n\nRequired qualifications\nSQL skills.',jobUrl:`https://jobs.ashbyhq.com/Offline/${id}`,applyUrl:`https://jobs.ashbyhq.com/Offline/${id}/application`,...extra})
const feed=(jobs,options={})=>Response.json({apiVersion:'1',jobs},options)
const cooldown=()=>{let at=0;return {get:()=>at,set:value=>{at=value}}}
const adapter=(request,options={})=>createAshby({request,cooldown:cooldown(),...options})
const retrieve=async(request,options={})=>(await adapter(request,options).retrieve([source]))[0]

test('Ashby identifies exact hosted board URLs and preserves case in canonical identity',()=>{
 assert.deepEqual(parseAshbyUrl('https://jobs.ashbyhq.com/Offline/'),{provider:'ashby',region:'global',token:'Offline',key:'ashby:global:Offline'})
 assert.equal(parseAshbyUrl('https://jobs.ashbyhq.com/Offline').key,'ashby:global:Offline')
 assert.notEqual(canonicalAshbyBoard({token:'offline'}).key,canonicalAshbyBoard(source).key)
 assert.throws(()=>canonicalAshbyBoard({}));assert.throws(()=>canonicalAshbyBoard({...source,region:'eu'}))
})
test('Ashby rejects malformed and unsupported board URLs, host confusion and traversal',()=>{
 for(const value of [null,3,'http://jobs.ashbyhq.com/Offline','https://user@jobs.ashbyhq.com/Offline','https://jobs.ashbyhq.com:443/Offline','https://jobs.ashbyhq.com.evil.test/Offline','https://jobs.ashbyhq.com@evil.test/Offline','https://jobs.ashbyhq.com/%2fOffline','https://jobs.ashbyhq.com/%252fOffline','https://jobs.ashbyhq.com/a/../Offline','https://jobs.ashbyhq.com/./Offline','https://jobs.ashbyhq.com/a\\Offline','https://jobs.ashbyhq.com/Offline/post-1','https://jobs.ashbyhq.com/Offline?x=1','https://jobs.ashbyhq.com/Offline#x','https://api.ashbyhq.com/Offline','https://example.com/careers'])assert.equal(parseAshbyUrl(value),null,String(value))
})
test('Ashby transport permits only its constructed documented endpoint',async()=>{
 const endpoint='https://api.ashbyhq.com/posting-api/job-board/Offline?includeCompensation=false'
 let calls=0;const transport=createProviderTransport({provider:'ashby',request:async()=>{calls++;return feed([])}})
 assert.equal(validateEndpoint('ashby',endpoint).hostname,'api.ashbyhq.com')
 for(const value of [endpoint.replace('https:','http:'),endpoint.replace('api.ashbyhq.com','127.0.0.1'),endpoint.replace('api.ashbyhq.com','169.254.169.254'),endpoint.replace('api.ashbyhq.com','api.ashbyhq.com.evil.test'),endpoint.replace('api.ashbyhq.com','user@api.ashbyhq.com'),endpoint.replace('api.ashbyhq.com','api.ashbyhq.com:443'),endpoint+'&skip=100',endpoint.replace('Offline','a/../Offline'),endpoint.replace('Offline','%2fOffline'),endpoint.replace('false','true')])await assert.rejects(transport.json(value))
 assert.equal(calls,0);await transport.json(endpoint);assert.equal(calls,1)
 assert.throws(()=>createProviderTransport({provider:'ashby',region:'eu'}))
})
test('Ashby uses shared public DNS pinning policy and rejects redirects',async()=>{
 for(const addresses of [[{address:'10.0.0.1',family:4}],[{address:'::1',family:6}],[{address:'8.8.8.8',family:4},{address:'169.254.169.254',family:4}]])await new Promise(resolve=>vettedLookup((host,opts,callback)=>callback(null,addresses))('api.ashbyhq.com',{},error=>{assert.ok(error);resolve()}))
 const result=await retrieve(async()=>new Response('private',{status:302,headers:{location:'http://localhost'}}))
 assert.equal(result.status,'failed');assert.equal(result.error.code,'HTTP_ERROR');assert.doesNotMatch(JSON.stringify(result),/private|localhost/)
})
test('Ashby valid empty boards use one request and explicit non-authoritative completeness',async()=>{
 const urls=[];const result=await adapter(async url=>{urls.push(url);return feed([])}).validateBoard(source)
 assert.deepEqual(urls,['https://api.ashbyhq.com/posting-api/job-board/Offline?includeCompensation=false'])
 assert.equal(result.status,'empty');assert.equal(result.boardIdentity,'ashby:global:Offline');assert.equal(result.snapshot.pages,1)
 assert.equal(result.snapshot.enumerationComplete,true);assert.equal(result.snapshot.identityComplete,true);assert.equal(result.snapshot.terminal,true);assert.equal(result.snapshot.lifecycleAuthoritative,false)
})
test('only explicitly listed postings normalize; identities include unlisted and irrelevant records',async()=>{
 const result=await retrieve(async()=>feed([raw('listed'),raw('unlisted',{isListed:false,descriptionPlain:null}),raw('irrelevant',{title:'Account Executive'}),raw('unknown',{isListed:undefined})]))
 assert.deepEqual(result.jobs.map(job=>job.providerJobId),['listed'])
 assert.deepEqual(result.snapshot.identities,['listed','unlisted','irrelevant','unknown']);assert.deepEqual(result.snapshot.listedIdentities,['listed','irrelevant'])
 assert.equal(result.snapshot.unlistedRecords,1);assert.equal(result.snapshot.unknownVisibilityRecords,1);assert.equal(result.invalid,1);assert.equal(result.snapshot.lifecycleAuthoritative,false)
 assert.throws(()=>normalizeAshby(raw('private',{isListed:false}),source))
})
test('duplicate identities are suppressed and conflicting visibility fails closed in either order',async()=>{
 const duplicate=await retrieve(async()=>feed([raw(),raw()]))
 assert.equal(duplicate.jobs.length,1);assert.equal(duplicate.snapshot.duplicateIdentities,1);assert.ok(duplicate.snapshot.consistencyWarnings.includes('DUPLICATE_IDENTITIES'))
 for(const flags of [[true,false],[false,true],[true,undefined]]){
  const result=await retrieve(async()=>feed(flags.map(isListed=>raw('same',{isListed}))))
  assert.equal(result.jobs.length,0);assert.ok(result.snapshot.consistencyWarnings.includes('CONFLICTING_VISIBILITY'));assert.deepEqual(result.snapshot.listedIdentities,[])
 }
})
test('unsupported envelopes and unknown API versions fail, without fabricated pagination',async()=>{
 for(const payload of [null,[],{}, {jobs:[]},{apiVersion:'2',jobs:[]},{apiVersion:'1',jobs:{}},{apiVersion:1,jobs:[]}]){
  const result=await retrieve(async()=>Response.json(payload));assert.equal(result.error.code,'INVALID_RESPONSE');assert.equal(result.snapshot.enumerationComplete,false)
 }
})
test('malformed records distinguish identity failures from document failures',async()=>{
 const result=await retrieve(async()=>feed([null,raw('bad',{title:null}),raw('missing',{id:undefined,jobUrl:undefined}),raw('valid')]))
 assert.equal(result.invalid,3);assert.equal(result.snapshot.identityComplete,false);assert.equal(result.snapshot.enumerationComplete,true)
 assert.deepEqual(result.snapshot.identities,['bad','valid']);assert.deepEqual(result.jobs.map(job=>job.providerJobId),['valid'])
})
test('documented hosted URL supplies posting identity when optional id is absent',()=>{
 const job=normalizeAshby(raw('opaque-post',{id:undefined}),source)
 assert.equal(job.providerJobId,'opaque-post');assert.equal(job.providerMetadata.identityProvenance,'hosted_url_path')
 assert.throws(()=>normalizeAshby(raw('opaque-post',{id:'different'}),source))
 assert.throws(()=>normalizeAshby(raw('opaque-post',{jobUrl:'https://jobs.ashbyhq.com/Other/opaque-post'}),source))
})
test('plain descriptions preserve programming literals and full qualification paragraphs',()=>{
 const input=raw(),before=structuredClone(input),job=normalizeAshby(input,source)
 assert.equal(job.description,input.descriptionPlain);assert.ok(job.description.includes('C++ <vector>'));assert.ok(job.description.includes('\n\nRequired qualifications\nSQL skills.'));assert.deepEqual(input,before)
 assert.equal(job.department,'Engineering');assert.equal(job.team,'Platform')
})
test('HTML fallback is readable and strips executable content without duplicating descriptions',()=>{
 const job=normalizeAshby(raw('html',{descriptionPlain:'',descriptionHtml:'<h2>Required qualifications</h2><ul><li>C++ &amp; Python</li><li>SQL</li></ul><script>steal()</script><style>hidden</style><p>Closing.</p>'}),source)
 for(const value of ['Required qualifications','- C++ & Python','- SQL','Closing.'])assert.ok(job.description.includes(value))
 assert.doesNotMatch(job.description,/steal|hidden|<script>/)
 const plain=normalizeAshby(raw('plain',{descriptionHtml:'Duplicate source not appended'}),source)
 assert.doesNotMatch(plain.description,/Duplicate source/)
})
test('employment enums map explicitly and unsupported values remain unknown',()=>{
 for(const [value,expected] of [['FullTime','full_time'],['PartTime','part_time'],['Intern','internship'],['Contract','contract'],['Temporary','temporary'],['CoOp','unknown'],['constructor','unknown'],[undefined,'unknown']])assert.equal(normalizeAshby(raw('job',{employmentType:value}),source).employmentType,expected)
})
test('primary structured address and deduplicated secondary addresses remain evidence',()=>{
 const secondary={location:'Bengaluru, India',address:{addressLocality:'Bengaluru',addressRegion:'Karnataka',addressCountry:'IND'}}
 const job=normalizeAshby(raw('locations',{location:'New York',address:{postalAddress:{addressLocality:'New York',addressRegion:'NY',addressCountry:'USA'}},secondaryLocations:[secondary,secondary]}),source)
 assert.deepEqual(job.locationMetadata.primaryAddress,{addressLocality:'New York',addressRegion:'NY',addressCountry:'USA'})
 assert.deepEqual(job.locationMetadata.secondary,['Bengaluru, India']);assert.deepEqual(job.locationMetadata.secondaryAddresses,[secondary]);assert.equal(job.locationMetadata.country,'USA');assert.equal(job.locationEligibility,'india')
})
test('documented workplace type overrides broad remote availability for Hybrid and OnSite',()=>{
 for(const [workplaceType,expected,geography] of [['Remote','remote','india_remote'],['Hybrid','hybrid','india'],['OnSite','on-site','india'],[undefined,'unknown','unknown'],['constructor','unknown','unknown']]){
  const job=normalizeAshby(raw('workplace',{location:'Remote, India',workplaceType,isRemote:true}),source)
  assert.equal(job.locationMetadata.workplaceType,expected);assert.equal(job.locationEligibility,geography);assert.equal(job.providerMetadata.isRemote,true)
 }
})
test('worldwide remote alone is not India eligible; explicit restrictions and country are respected',()=>{
 for(const [location,descriptionPlain,address,expected] of [['Worldwide','Build APIs',undefined,'unknown'],['Remote','Remote within India.',undefined,'india_remote'],['Remote','Not hiring in India.',undefined,'other'],['Remote','Build APIs',{postalAddress:{addressCountry:'USA'}},'other'],['Remote','Build APIs',{postalAddress:{addressCountry:'IND'}},'india_remote'],['Remote','Remote within India.',{postalAddress:{addressCountry:'USA'}},'unknown']])assert.equal(normalizeAshby(raw('geo',{location,descriptionPlain,address,workplaceType:'Remote',isRemote:true}),source).locationEligibility,expected)
})
test('original hosted/application links and separate publication semantics are preserved',()=>{
 const jobUrl='https://jobs.ashbyhq.com/Offline/post-1?source=one',applyUrl='https://jobs.ashbyhq.com/Offline/post-1/application?source=two'
 const job=normalizeAshby(raw('post-1',{jobUrl,applyUrl,publishedAt:'2026-05-01T12:00:00.000+05:30'}),source)
 assert.equal(job.hostedUrl,jobUrl);assert.equal(job.applicationUrl,applyUrl);assert.equal(job.postedAt.toISOString(),'2026-05-01T06:30:00.000Z');assert.equal(job.providerUpdatedAt,null);assert.equal(job.providerMetadata.publishedAtSemantics,'last_published')
 assert.equal(job.employer.provenance,'configured_label')
 for(const publishedAt of [undefined,null,'yesterday','2026-02-30T12:00:00Z','2026-01-01','2026-01-01T12:00:00'])assert.equal(normalizeAshby(raw('date',{publishedAt}),source).postedAt,null)
 assert.equal(normalizeAshby(raw('date',{publishedAt:'2024-02-29T12:00:00Z'}),source).postedAt.toISOString(),'2024-02-29T12:00:00.000Z')
})
test('returned links reject foreign hosts, wrong board/id, redirects by URL and encoded traversal',()=>{
 for(const applyUrl of ['https://evil.test/Offline/post-1/application','http://jobs.ashbyhq.com/Offline/post-1/application','https://jobs.ashbyhq.com/Other/post-1/application','https://jobs.ashbyhq.com/Offline/other/application','https://jobs.ashbyhq.com/Offline/%2f/application','https://user@jobs.ashbyhq.com/Offline/post-1/application'])assert.throws(()=>normalizeAshby(raw('post-1',{applyUrl}),source))
})
test('missing optional metadata and links remain unknown, never inferred from board slug',()=>{
 const job=normalizeAshby({id:'standalone',isListed:true,title:'Backend Engineer',descriptionPlain:'Build APIs.'},{token:'Offline'})
 assert.equal(job.company,null);assert.deepEqual(job.employer,{name:null,provenance:'unknown'});assert.equal(job.location,'');assert.equal(job.locationMetadata.primary,null);assert.deepEqual(job.locationMetadata.secondary,[]);assert.equal(job.locationMetadata.primaryAddress,null)
 assert.equal(job.locationEligibility,'unknown');assert.equal(job.employmentType,'unknown');assert.equal(job.postedAt,null);assert.equal(job.hostedUrl,null);assert.equal(job.applicationUrl,null);assert.equal(job.experienceLevel,'unknown')
})
test('description/metadata bounds reject truncation and fingerprints are deterministic',()=>{
 assert.throws(()=>normalizeAshby(raw('large',{descriptionPlain:'x'.repeat(256*1024+1)}),source))
 assert.throws(()=>normalizeAshby(raw('large',{secondaryLocations:Array(101).fill({})}),source))
 assert.equal(normalizeAshby(raw(),source).documentHash,normalizeAshby(raw(),source).documentHash)
 assert.notEqual(normalizeAshby(raw(),source).documentHash,normalizeAshby(raw('post-1',{descriptionPlain:'Changed'}),source).documentHash)
})
test('source response/record/retention budgets prevent authoritative results',async()=>{
 const bytes=await retrieve(async()=>feed([raw()]),{maxSourceBytes:10});assert.equal(bytes.error.code,'TOO_LARGE');assert.equal(bytes.snapshot.truncated,true)
 const records=await retrieve(async()=>feed([raw('a'),raw('b')]),{maxRecords:1});assert.equal(records.error.code,'CAPACITY')
 const retained=await retrieve(async()=>feed([raw()]),{maxRetainedChars:1});assert.equal(retained.error.code,'CAPACITY');assert.deepEqual(retained.jobs,[]);assert.equal(retained.snapshot.lifecycleAuthoritative,false)
 const size=JSON.stringify(normalizeAshby(raw(),source)).length
 const results=await adapter(async()=>feed([raw()]),{maxRetainedChars:size}).retrieve([source,source])
 assert.equal(results[0].status,'success');assert.equal(results[1].status,'failed')
 for(const options of [{maxRecords:10001},{maxSourceBytes:0},{maxDurationMs:0},{maxRetainedChars:0}])assert.throws(()=>adapter(async()=>feed([]),options))
})
test('actual streamed bytes are bounded despite misleading Content-Length',async()=>{
 const result=await retrieve(async()=>new Response(new ReadableStream({start(controller){controller.enqueue(Buffer.from('['));controller.enqueue(Buffer.from(' '.repeat(20)));controller.close()}}),{headers:{'content-type':'application/json','content-length':'1'}}),{maxSourceBytes:10})
 assert.equal(result.error.code,'TOO_LARGE');assert.equal(result.snapshot.enumerationComplete,false)
})
test('source deadline aborts requests and duration exhaustion remains incomplete',async()=>{
 const timeout=await retrieve(async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('private diagnostic')),{once:true})),{maxDurationMs:20})
 assert.equal(timeout.error.code,'TIMEOUT');assert.equal(timeout.snapshot.budgetFailure,'DURATION');assert.doesNotMatch(JSON.stringify(timeout),/private diagnostic/)
 let clock=0
 const duration=await retrieve(async()=>{clock=100;return feed([])},{now:()=>clock,maxDurationMs:50})
 assert.equal(duration.snapshot.enumerationComplete,false);assert.equal(duration.snapshot.budgetFailure,'DURATION')
})
test('request timeout and transient failures are sanitized and independent across sources',async()=>{
 const timeout=await retrieve(async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('secret')),{once:true})),{timeoutMs:10})
 assert.equal(timeout.error.code,'TIMEOUT');assert.equal(timeout.snapshot.budgetFailure,null)
 let calls=0;const results=await adapter(async()=>++calls===1?feed([],{status:503}):feed([])).retrieve([source,{token:'Next'}])
 assert.equal(results[0].error.code,'HTTP_ERROR');assert.equal(results[1].status,'empty')
 for(const status of [403,404,500])assert.equal((await retrieve(async()=>feed([],{status}))).status,'failed')
 const network=await retrieve(async()=>{throw Error('private host')});assert.equal(network.error.code,'NETWORK');assert.doesNotMatch(JSON.stringify(network),/private host/)
})
test('Ashby Retry-After cooldown is shared by provider and independent of Lever/Greenhouse',async()=>{
 let clock=1000,calls=0;const request=async()=>{calls++;return feed([],{status:429,headers:{'retry-after':'2'}})}
 const first=createAshby({request,now:()=>clock}),second=createAshby({request,now:()=>clock})
 assert.equal((await first.retrieve([source]))[0].error.code,'RATE_LIMITED');await second.retrieve([source]);assert.equal(calls,1)
 await createProviderTransport({provider:'lever',request:async()=>Response.json([]),now:()=>clock}).json('https://api.lever.co/v0/postings/offline?mode=json&skip=0&limit=100')
 await createProviderTransport({request:async()=>Response.json({jobs:[]}),now:()=>clock}).json('https://boards-api.greenhouse.io/v1/boards/offline/jobs?content=true')
 clock+=2001;await second.retrieve([source]);assert.equal(calls,2)
})
test('Ashby HTTP-date Retry-After is honored without immediate retries',async()=>{
 let clock=Date.parse('2026-01-01T00:00:00Z'),calls=0
 const ashby=adapter(async()=>{calls++;return feed([],{status:429,headers:{'retry-after':'Thu, 01 Jan 2026 00:01:00 GMT'}})},{now:()=>clock})
 await ashby.retrieve([source]);clock+=59000;await ashby.retrieve([source]);assert.equal(calls,1);clock+=1001;await ashby.retrieve([source]);assert.equal(calls,2)
})
test('Ashby remains unregistered alongside Lever; only Greenhouse is active',()=>{
 const registry=createProviderRegistry();assert.deepEqual(registry.identifiers,['greenhouse'])
 for(const provider of ['ashby','lever'])assert.throws(()=>registry.get(provider))
 assert.equal(registry.identify('https://jobs.ashbyhq.com/Offline'),null)
})
