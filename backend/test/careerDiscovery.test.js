import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {publicCareerUrl,publicCareerAddress,careerLookup,robotsAllowed,createCareerTransport} from '../src/services/careerTransport.js'
import {createCareerResolver} from '../src/services/careerResolver.js'
import {extractCareerPage} from '../src/services/careerExtraction.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createCustomCareers,customIdentity,normalizeStructuredJob} from '../src/services/customCareers.js'
import {createSmartRecruiters,parseSmartRecruitersUrl} from '../src/services/smartrecruiters.js'
import {validateEndpoint} from '../src/services/providerTransport.js'
import {parseCompanyImport} from '../src/services/companyImport.js'
const page='https://employer.example.com/careers',providers=createHuntProviders(),secret='offline-career-test-signing-secret-32-bytes'
const jsonJob={ '@type':'JobPosting',title:'Backend Engineer',description:'C++ vector<T> development. Required: 0 to 2 years of experience.',url:page+'/backend',hiringOrganization:{name:'Synthetic Employer'},jobLocation:{address:{addressLocality:'Bengaluru',addressCountry:'IN'}},employmentType:'FULL_TIME',datePosted:'2026-12-01'}
const jsonHtml='<script type="application/ld+json">'+JSON.stringify({'@graph':[jsonJob]})+'</script>'

test('career URL policy rejects credentials, ports, literals, traversal, private names and unsafe schemes',()=>{
 for(const url of ['http://example.com','https://127.0.0.1','https://[::1]','https://2130706433','https://0x7f000001','https://user:pass@example.com','https://example.com:8443','https://metadata.google.internal','https://server.local','https://example.com/../secret','https://example.com/%2e%2e/','https://example.com/a%2fb','https://example.com\\@127.0.0.1'])assert.throws(()=>publicCareerUrl(url),undefined,url)
 assert.equal(publicCareerUrl(page+'#section').href,page)
})
test('career DNS pins only public IPv4/global IPv6 and rejects mixed private, metadata and special ranges',async()=>{
 for(const address of ['127.0.0.1','169.254.169.254','100.100.100.200','10.0.0.1','::1','::ffff:127.0.0.1','fe80::1','fc00::1','2001:db8::1','2002:7f00:1::1'])assert.equal(publicCareerAddress(address),false,address)
 assert.equal(publicCareerAddress('2606:4700:4700::1111'),true)
 const lookup=answers=>new Promise(resolve=>careerLookup((_h,_o,done)=>done(null,answers))('example.com',{all:true},(e,a)=>resolve({e,a})))
 assert.ok((await lookup([{address:'1.1.1.1',family:4},{address:'10.0.0.1',family:4}])).e)
 assert.equal((await lookup([{address:'2606:4700:4700::1111',family:6},{address:'1.1.1.1',family:4}])).a[0].family,4)
})
test('robots policy applies longest path, allow ties, wildcard and specific user agent restrictions',()=>{
 assert.equal(robotsAllowed('User-agent: *\nDisallow: /careers','/careers'),false)
 assert.equal(robotsAllowed('User-agent: *\nDisallow: /\nAllow: /careers','/careers/jobs'),true)
 assert.equal(robotsAllowed('User-agent: *\nDisallow: /*private*','/jobs/private/123'),false)
 assert.equal(robotsAllowed('User-agent: GhostApplyCareerResolver\nDisallow: /\nUser-agent: *\nAllow: /','/jobs'),false)
})
test('career transport validates redirects before connection and blocks denied robots without fetching pages',async()=>{
 const calls=[];const t=createCareerTransport({request:async url=>{calls.push(url);return url.endsWith('robots.txt')?new Response('User-agent: *\nDisallow: /careers',{status:200}):Response.redirect('https://127.0.0.1/secret')}})
 await assert.rejects(t.page(page),e=>e.code==='ROBOTS_DENIED');assert.equal(calls.length,1);t.close()
 const t2=createCareerTransport({request:async url=>url.endsWith('robots.txt')?new Response('',{status:404}):Response.redirect('https://169.254.169.254/latest')})
 await assert.rejects(t2.page(page),e=>e.code==='UNSAFE_URL');t2.close()
})
test('career transport enforces actual streamed byte counts, request budgets, cancellation and restricted responses',async()=>{
 for(const status of [401,403,429]){const t=createCareerTransport({request:async()=>new Response('private-body-must-not-leak',{status})});await assert.rejects(t.page('https://status'+status+'.example.com/careers'),e=>!e.message.includes('private-body'));t.close()}
 const t=createCareerTransport({maxBytes:10,request:async url=>url.endsWith('robots.txt')?new Response('',{status:404}):new Response('x'.repeat(11),{headers:{'content-type':'text/html'}})})
 await assert.rejects(t.page('https://size.example.com/careers'),e=>e.code==='TOO_LARGE');t.close()
 const t2=createCareerTransport({maxRequests:1,request:async()=>new Response('',{status:404})});await assert.rejects(t2.page('https://budget.example.com/careers'),e=>e.code==='REQUEST_BUDGET');t2.close()
 const c=new AbortController();c.abort();const t3=createCareerTransport({signal:c.signal,request:async(_u,{signal})=>{signal.throwIfAborted()}});await assert.rejects(t3.page('https://cancel.example.com/careers'),e=>e.code==='TIMEOUT');t3.close()
})
test('resolver detects direct, official, iframe, JSON and ambiguous sources with owner-bound confirmation proofs',async()=>{
 const resolver=createCareerResolver({providers,secret,transportFactory:()=>({page:async()=>({url:page,text:'<iframe src="https://boards.greenhouse.io/embed/job_board?for=alpha"></iframe><a href="https://jobs.lever.co/beta/opaque-job">Jobs</a>'}),stats:()=>({requests:1}),close(){}})})
 const r=await resolver.resolve('alice',page);assert.equal(r.candidates.length,2);assert.equal(r.requiresConfirmation,true)
 assert.throws(()=>resolver.verify('alice',r.candidates[0].proof),e=>e.code==='CONFIRM_SOURCE')
 assert.equal(resolver.verify('alice',r.candidates[0].proof,true).source.provider,'greenhouse')
 assert.throws(()=>resolver.verify('bob',r.candidates[0].proof,true));assert.throws(()=>resolver.verify('alice',r.candidates[0].proof+'x',true))
 const direct=await resolver.resolve('alice','https://jobs.eu.lever.co/demo');assert.equal(direct.candidates[0].source.region,'eu')
 const workday=await resolver.resolve('alice','https://company.wd1.myworkdayjobs.com/Careers');assert.equal(workday.code,'WORKDAY_UNSUPPORTED')
})
test('declared custom records and conservative job-detail HTML preserve descriptions, provenance and unknown apply links',()=>{
 const data=extractCareerPage(jsonHtml,page);assert.equal(data.jobs.length,1)
 const source={...customIdentity(page),name:'Configured label'},job=normalizeStructuredJob(data.jobs[0].raw,source)
 assert.ok(job.description.includes('C++ vector<T>'));assert.equal(job.company,'Synthetic Employer');assert.equal(job.applicationUrl,null);assert.equal(job.postedAt.toISOString(),'2026-12-01T00:00:00.000Z');assert.equal(job.locationEligibility,'india')
 const html='<main><h1>Backend Engineer</h1><p>Location: Bengaluru, India</p><h2>Requirements</h2><p>'+('Build reliable backend REST services with PostgreSQL. ').repeat(8)+'</p><a href="#apply">Apply now</a></main>'
 const fallback=extractCareerPage(html,page+'/backend');assert.equal(fallback.jobs[0].method,'conservative_job_detail_html')
 const normalized=normalizeStructuredJob(fallback.jobs[0].raw,source);assert.equal(normalized.applicationUrl,page+'/backend#apply')
 assert.equal(extractCareerPage('<main><h1>Careers</h1><a href="/jobs/backend">Backend Engineer</a></main>',page).jobs.length,0)
})
test('custom retrieval bounds records, detects duplicates and invalid identities, and never grants lifecycle authority',async()=>{
 const source={...customIdentity(page),name:'Synthetic'},adapter=createCustomCareers({request:async url=>url.endsWith('robots.txt')?new Response('',{status:404}):new Response('<script type="application/ld+json">'+JSON.stringify([jsonJob,jsonJob,{...jsonJob,url:null}])+'</script>',{headers:{'content-type':'text/html'}})})
 const [r]=await adapter.retrieve([source]);assert.equal(r.jobs.length,1);assert.equal(r.snapshot.duplicateIdentities,1);assert.equal(r.invalid,1);assert.equal(r.snapshot.identityComplete,false);assert.equal(r.snapshot.lifecycleAuthoritative,false)
})
const smartRaw=id=>({id,name:'Backend Engineer',active:true,company:{name:'Synthetic'},location:{city:'Bengaluru',country:'IN',remote:true},typeOfEmployment:{label:'Full-time'},jobAd:{sections:{jobDescription:{title:'Responsibilities',text:'Build REST APIs.'},qualifications:{title:'Qualifications',text:'No experience required.'}}},applyUrl:'https://jobs.smartrecruiters.com/Synthetic/'+id+'-backend'})
test('SmartRecruiters parsing and endpoint policy reject host confusion and ref injection',()=>{
 assert.equal(parseSmartRecruitersUrl('https://careers.smartrecruiters.com/Synthetic').key,'smartrecruiters:global:synthetic')
 for(const url of ['http://careers.smartrecruiters.com/company','https://careers.smartrecruiters.com.evil.test/company','https://user@careers.smartrecruiters.com/company','https://careers.smartrecruiters.com/company%2fother'])assert.equal(parseSmartRecruitersUrl(url),null)
 assert.throws(()=>validateEndpoint('smartrecruiters','https://api.smartrecruiters.com/v1/companies/foo/postings/../../secret'))
 assert.ok(validateEndpoint('smartrecruiters','https://api.smartrecruiters.com/v1/companies/foo/postings?limit=100&offset=0'))
})
test('SmartRecruiters fetches full sections through internally built details and preserves original evidence',async()=>{
 const calls=[],adapter=createSmartRecruiters({request:async url=>{calls.push(url);return Response.json(url.includes('?')?{totalFound:1,content:[{id:'123',name:'Backend Engineer',location:{country:'IN'},ref:'https://127.0.0.1/secret'}]}:smartRaw('123'))}})
 const [r]=await adapter.retrieve([{token:'synthetic'}]);assert.equal(r.jobs.length,1);assert.equal(calls[1],'https://api.smartrecruiters.com/v1/companies/synthetic/postings/123');assert.ok(r.jobs[0].description.includes('Qualifications'));assert.equal(r.jobs[0].applicationUrl,smartRaw('123').applyUrl);assert.equal(r.jobs[0].locationEligibility,'india_remote');assert.equal(r.snapshot.lifecycleAuthoritative,false)
})
test('SmartRecruiters empty, malformed, duplicate and budgeted feeds remain explicit and nonauthoritative',async()=>{
 for(const payload of [{totalFound:0,content:[]},{unexpected:[]},{totalFound:2,content:[{id:'1'},{id:'1'}]}]){
  const [r]=await createSmartRecruiters({maxRequests:1,request:async()=>Response.json(payload)}).retrieve([{token:'demo'}]);assert.equal(r.snapshot.lifecycleAuthoritative,false);if(payload.totalFound===0)assert.equal(r.status,'empty');else if(payload.unexpected)assert.equal(r.status,'failed');else assert.equal(r.snapshot.duplicateIdentities,1)
 }
 const [r]=await createSmartRecruiters({maxRequests:1,request:async()=>Response.json({totalFound:1,content:[{id:'123',name:'Backend Engineer',location:{country:'IN'}}]})}).retrieve([{token:'demo'}]);assert.equal(r.snapshot.budgetFailure,'CAPACITY');assert.equal(r.status,'failed')
})
test('bulk parser supports quoted CSV, duplicate rows for detection, 100-company input and rejects malformed oversized input',()=>{
 assert.deepEqual(parseCompanyImport('name,career_url\n"Company, Inc",https://example.com/careers','csv'),[{label:'Company, Inc',url:'https://example.com/careers'}])
 assert.equal(parseCompanyImport(Array(100).fill(page).join('\n')).length,100)
 for(const [text,format] of [['name,url\n"missing quote,https://example.com','csv'],[Array(101).fill(page).join('\n'),'urls'],['company,url\nX,','csv']])assert.throws(()=>parseCompanyImport(text,format))
})
test('starter catalog has 50 unique source URLs with explicit historical verification evidence and no hiring claim',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../src/config/careerCatalog.json',import.meta.url),'utf8'));assert.equal(catalog.length,50);assert.equal(new Set(catalog.map(c=>c.careerUrl)).size,50);assert.ok(catalog.every(c=>c.verification.at&&c.verification.evidenceUrl&&publicCareerUrl(c.careerUrl)))
})
test('persistent local compose uses an explicit separate project, external named volume and loopback non-v3 port',async()=>{
 const compose=await readFile(new URL('../../compose.v4.local.yml',import.meta.url),'utf8');assert.match(compose,/name: ghostapply-v4-personal/);assert.match(compose,/127\.0\.0\.1:5434:5432/);assert.match(compose,/external: true/);assert.ok(!compose.includes('5433'))
})
