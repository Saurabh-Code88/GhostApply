import assert from 'node:assert/strict'
import {createHuntService} from '../src/services/hunts.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createCareerResolver} from '../src/services/careerResolver.js'
import {createRagService} from '../src/services/rag.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {ragConfig} from '../src/config/rag.js'

export async function validateCareerFlow({pool,check}){
 const owner='career-fixture',secret='deterministic-career-fixture-secret-32',page='https://synthetic.example.com/careers',description='Build backend software in Bengaluru, India. No professional experience required. Python PostgreSQL REST APIs.'
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'Backend Engineer',description,url:page+'/backend',jobLocation:{address:{addressLocality:'Bengaluru',addressCountry:'IN'}},employmentType:'FULL_TIME'})+'</script>'
 const providers=createHuntProviders({request:async url=>{
  const u=new URL(url)
  if(u.hostname==='synthetic.example.com')return new Response(u.pathname==='/robots.txt'?'User-agent: *\nAllow: /':html,{headers:{'content-type':u.pathname==='/robots.txt'?'text/plain':'text/html'}})
  assert.equal(u.hostname,'api.smartrecruiters.com')
  return Response.json(u.search?{totalFound:1,content:[{id:'sr-1',name:'Backend Engineer',location:{country:'IN'}}]}:{id:'sr-1',name:'Backend Engineer',company:{name:'Synthetic SR'},location:{city:'Bengaluru',country:'IN'},jobAd:{sections:{jobDescription:{text:description}}},typeOfEmployment:{label:'Full-time'},jobAdUrl:'https://jobs.smartrecruiters.com/Synthetic/sr-1-backend'})
 }})
 const resolver=createCareerResolver({providers,secret,transportFactory:()=>({page:async()=>({url:page,text:html}),close(){}})})
 const service=createHuntService({pool,providers,resolver,environment:{NODE_ENV:'test',MULTISOURCE_HUNTS_ENABLED:'true',JWT_SECRET:secret}})
 try{
  await pool.query('INSERT INTO users(id,email,password,createdat,updatedat) VALUES($1,$2,$3,now(),now())',[owner,'career-fixture@example.invalid','synthetic'])
  const batch=await service.resolveBatch(owner,{entries:[{url:page,label:'Synthetic Custom'},{url:'https://careers.smartrecruiters.com/Synthetic',label:'Synthetic SR'}]})
  assert.equal(batch.results.length,2)
  await assert.rejects(service.add('bob',{resolutionProof:batch.results[0].candidates[0].proof}),e=>e.status>=400)
  const saved=await service.saveBatch(owner,{entries:batch.results.map(r=>({resolutionProof:r.candidates[0].proof,label:r.label,confirmed:true}))})
  assert.ok(saved.results.every(r=>r.status==='saved'))
  const sources=saved.results.map(r=>r.source),sourceIds=sources.map(s=>s.id)
  assert.ok((await service.resolveBatch(owner,{entries:[{url:page}]})).results[0].candidates[0].duplicate)
  check('Career resolver proofs are owner-bound; bulk source saving and duplicate detection persist both new provider types')
  const run=await service.create(owner,{sourceIds,requestKey:'career-fixture-first'});service.wake();await service.drain()
  assert.equal((await service.get(owner,run.id)).status,'succeeded')
  const config=ragConfig({}),vector=[1,...Array(383).fill(0)];let calls=0
  const embeddings={tokenizer:async()=>({encode:t=>t.split(/\s+/).map((_,i)=>i)}),embed:async()=>vector,embedBatch:async texts=>{calls+=texts.length;return texts.map(()=>vector)}}
  const rag=createRagService({pool,config,embeddings,logger:{log(){},warn(){}}})
  await rag.index(owner,{limit:100})
  const snapshot=async()=>(await pool.query("SELECT j.id,j.documenthash,j.applicationurl,c.id chunkid,c.embedding::text bytes FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 ORDER BY j.id,c.id",[owner])).rows
  const before=await snapshot(),count=calls;assert.equal(new Set(before.map(r=>r.id)).size,2);assert.ok(before.every(r=>r.applicationurl===null&&r.bytes))
  const second=await service.create(owner,{sourceIds,requestKey:'career-fixture-refetch'});service.wake();await service.drain();assert.equal((await service.get(owner,second.id)).status,'succeeded')
  await rag.index(owner,{limit:100});assert.equal(calls,count);assert.deepEqual(await snapshot(),before)
  const hybrid=createHybridRag({pool,config,embeddings,generator:async()=>({status:'unavailable',reason:'OFFLINE'})})
  for(const provider of ['custom','smartrecruiters']){const r=await hybrid.search(owner,{query:'Python backend',filters:{provider},limit:10});assert.equal(r.jobs.length,1);assert.equal(r.jobs[0].provider,provider);assert.equal(r.jobs[0].applicationUrl,null);assert.ok(r.sources.every(s=>s.jobId===r.jobs[0].jobId))}
  check('SmartRecruiters/custom hunt, indexing, filtered hybrid citations and unchanged refetch preserve IDs, hashes, vectors and honest missing application URLs')
 }finally{await service.close()}
}
