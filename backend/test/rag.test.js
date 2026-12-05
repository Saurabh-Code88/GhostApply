import test from 'node:test'
import assert from 'node:assert/strict'
import { ragConfig } from '../src/config/rag.js'
import { preprocessDocument, chunkDocument, textHash } from '../src/services/jobDocuments.js'
import {createHash} from 'node:crypto'
import { createRagEmbeddings, validateUnitVector } from '../src/services/ragEmbeddings.js'
import { createEmbeddingGenerator } from '../src/utils/embeddings.js'
import { createRagService, retrievalOptions, indexingOptions } from '../src/services/rag.js'
import { createRagStore } from '../src/db/rag.js'
import { parseIndexArgs, runIndexCommand } from '../src/scripts/ragIndex.js'
import { createApp } from '../src/app.js'
import { accessToken } from '../src/services/auth.js'
import { HttpError } from '../src/utils/httpError.js'
const config=ragConfig({RAG_CHUNK_TOKENS:'64',RAG_OVERLAP_TOKENS:'8'})
// Deliberately synthetic tokenizer/vectors: offline control-flow tests, not real model output.
const tokenizer={model_max_length:512,encode:(text,{add_special_tokens=true}={})=>Array((text.trim()?text.trim().split(/\s+/).length:0)+(add_special_tokens?2:0)).fill(1)}
const vector=()=>[1,...Array(383).fill(0)]
const logger={log(){},warn(){}}
const description=prefix=>`Responsibilities\n\n${Array.from({length:180},(_,i)=>`${prefix}_word${i}`).join(' ')}\n\nRequired qualifications\n\nPython SQL and PostgreSQL skills.`

test('preprocessing preserves paragraphs/headings, source facts and literals without rewriting',()=>{
  assert.equal(preprocessDocument('  Requirements\r\n\r\n\r\n  C++ <vector>\t and SQL  \r\n'), 'Requirements\n\nC++ <vector> and SQL')
  assert.throws(()=>preprocessDocument(' \n '));assert.throws(()=>preprocessDocument(null))
})
test('chunking is deterministic, tokenizer-bounded and content-hashed with stable ordering',()=>{
  const a=chunkDocument(description('x'),tokenizer,config),b=chunkDocument(description('x'),tokenizer,config)
  assert.deepEqual(a,b);assert.ok(a.length>1);assert.ok(a.every((c,i)=>c.chunkIndex===i&&c.tokenCount<=64&&c.contentHash===textHash(c.content)))
  assert.equal(new Set(a.map(c=>c.contentHash)).size,a.length);assert.equal(a[0].sectionLabel,'Responsibilities')
})
test('synchronous chunking preserves the pre-change golden fingerprint',()=>{
 const tokens={model_max_length:256,encode:(s,{add_special_tokens=true}={})=>Array(Math.ceil(s.length/4)+(add_special_tokens?2:0)).fill(1)}
 const text='Required qualifications\n\n'+('Python C++ SQL and Unicode 💻 skills. '.repeat(180)),profile=ragConfig({})
 const result=chunkDocument(text,tokens,profile)
 assert.equal(createHash('sha256').update(JSON.stringify(result)).digest('hex'),'6bf393eeae23e925fed7b8786d3455a12e3eb506badb4e441606049306f0fc67')
})
test('paragraph boundaries are preferred and overlap retains source context within budget',()=>{
  const first=Array.from({length:40},(_,i)=>'first'+i).join(' '),second=Array.from({length:40},(_,i)=>'second'+i).join(' ')
  const chunks=chunkDocument(first+'\n\n'+second,tokenizer,config)
  assert.equal(chunks[0].content,first)
  const tail=chunks[0].content.split(' ').slice(-8).join(' ')
  assert.ok(chunks[1].content.startsWith(tail));assert.ok(chunks[1].tokenCount<=64)
})
test('heading-free long descriptions retain source coverage and do not use a 4000-char preview',()=>{
  const words=Array.from({length:3000},(_,i)=>'longword'+i),chunks=chunkDocument(words.join(' '),tokenizer,config)
  const represented=new Set(chunks.flatMap(c=>c.content.split(/\s+/)))
  assert.ok(words.every(word=>represented.has(word)));assert.ok(chunks.length>40)
})
test('repeated paragraphs do not create duplicate chunk contents',()=>{
  const text=Array(6).fill('Same employer requirements paragraph with Python and SQL.').join('\n\n')
  const chunks=chunkDocument(text,tokenizer,config)
  assert.equal(new Set(chunks.map(c=>c.contentHash)).size,chunks.length)
})
test('chunking handles Unicode and oversized words without splitting surrogate pairs',()=>{
  const chunks=chunkDocument(('\ud83d\udcbb '.repeat(500))+'X'.repeat(12000),tokenizer,config)
  assert.ok(chunks.every(c=>c.content.isWellFormed()&&c.tokenCount<=64&&c.content.length<=8192))
  assert.ok(chunks.some(c=>c.content.endsWith('X')))
})
test('processing version changes for model/chunk profiles but not batch/concurrency controls',()=>{
  assert.notEqual(config.processingVersion,ragConfig({RAG_CHUNK_TOKENS:'96'}).processingVersion)
  assert.notEqual(config.processingVersion,ragConfig({RAG_CHUNK_TOKENS:'64',RAG_OVERLAP_TOKENS:'8',RAG_EMBEDDING_VERSION:'new-model-revision'}).processingVersion)
  assert.equal(config.processingVersion,ragConfig({RAG_CHUNK_TOKENS:'64',RAG_OVERLAP_TOKENS:'8',RAG_EMBEDDING_CONCURRENCY:'2'}).processingVersion)
  for(const env of [{RAG_CHUNK_TOKENS:'512'},{RAG_OVERLAP_TOKENS:'90'},{RAG_EMBEDDING_CONCURRENCY:'99'}])assert.throws(()=>ragConfig(env))
})
test('RAG shares lazy local pipeline, enforces cache-only selection and bypasses legacy truncation',async()=>{
  let loads=0,seen
  const make=createEmbeddingGenerator({environment:{EMBEDDING_PROVIDER:'huggingface'},loadTransformers:async()=>({env:{},pipeline:async(task,model,options)=>{
    loads++;assert.equal(options.local_files_only,true);const f=async text=>{seen=text;return {data:vector()}};f.tokenizer=tokenizer;return f
  }}),post:()=>assert.fail('No hosted API'),logger})
  const embeddings=createRagEmbeddings({config,getPipeline:()=>make.getLocalPipeline({localOnly:true})})
  await Promise.all([embeddings.tokenizer(),embeddings.tokenizer()]);await embeddings.embed('x'.repeat(6000))
  assert.equal(loads,1);assert.equal(seen.length,6000)
})
test('invalid dimensions, NaN, zero and non-normalized vectors are rejected',()=>{
  for(const value of [Array(383).fill(0),Array(384).fill(NaN),Array(384).fill(0),Array(384).fill(1)])assert.throws(()=>validateUnitVector(value))
  assert.equal(validateUnitVector(vector()).length,384)
})
test('query/token limits are explicit rather than silently truncated',async()=>{
  let calls=0
  const extractor=async()=>{calls++;return {data:vector()}};extractor.tokenizer=tokenizer
  const embeddings=createRagEmbeddings({config,getPipeline:async()=>extractor})
  await assert.rejects(embeddings.embed(Array(300).fill('word').join(' ')),e=>e.code==='QUERY_TOO_LONG')
  assert.equal(calls,0)
})
test('embedding batches bound concurrency and drain before failure returns',async()=>{
  let active=0,max=0
  const extractor=async text=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,4));active--;if(text==='fail')throw new Error('Private raw error');return {data:vector()}};extractor.tokenizer=tokenizer
  const embeddings=createRagEmbeddings({config:{...config,concurrency:2},getPipeline:async()=>extractor})
  await embeddings.embedBatch(['a','b','c','d']);assert.equal(max,2)
  await assert.rejects(embeddings.embedBatch(['fail','b','c','d']),e=>e.code==='RAG_INFERENCE_FAILED'&&!e.message.includes('Private'));assert.equal(active,0)
  await assert.rejects(embeddings.embedBatch(Array(9).fill('text')))
})
function fixture(){
  const rows=[{id:'a',owner:'alice',description:description('alice'),stale:true},{id:'b',owner:'bob',description:description('bob'),stale:true}]
  const chunks=new Map(),manifests=new Map(),locks=new Set();let calls=0,fail=false,change=false
  const snapshot=row=>textHash(JSON.stringify([row.owner,row.description]))
  const ready=row=>{const m=manifests.get(row.id);return !!m&&!row.stale&&m.hash===snapshot(row)&&m.version===config.processingVersion&&m.count===chunks.get(row.id)?.length}
  const session=owner=>({
    async status(){const owned=rows.filter(r=>r.owner===owner);return {availableDocuments:owned.length,indexedDocuments:owned.filter(ready).length,pendingDocuments:owned.filter(r=>!ready(r)).length,validChunks:owned.filter(ready).reduce((n,r)=>n+chunks.get(r.id).length,0)}},
    async candidates(limit,force){return rows.filter(r=>r.owner===owner&&(force||!ready(r))).slice(0,limit).map(r=>r.id)},
    async load(id){const row=rows.find(r=>r.id===id&&r.owner===owner);return row?{...row,snapshot:snapshot(row),ready:ready(row)}:null},
    async reusable(id){return (chunks.get(id)||[]).map(c=>({content:c.content,contenthash:c.contentHash,vector:JSON.stringify(c.embedding)}))},
    async publish(id,hash,values){const row=rows.find(r=>r.id===id&&r.owner===owner);if(change){row.description+=' changed';change=false}if(!row||hash!==snapshot(row))return false;chunks.set(id,structuredClone(values));manifests.set(id,{hash,version:config.processingVersion,count:values.length});row.stale=false;return true}
  })
  const store={async status(owner){return session(owner).status()},async preview(owner,limit,force){const s=session(owner);return {status:await s.status(),ids:await s.candidates(limit,force)}},
    async withOwner(owner,work){if(locks.has(owner))throw new HttpError(409,'RAG_INDEX_IN_PROGRESS','Busy');locks.add(owner);try{return await work(session(owner))}finally{locks.delete(owner)}},
    async search(owner,embedding,topK,filters){assert.equal(owner,'alice');assert.equal(topK,3);assert.equal(filters.company,'Example');return []}}
  const embeddings={tokenizer:async()=>tokenizer,embed:async()=>vector(),embedBatch:async texts=>{calls+=texts.length;if(fail)throw new Error('Offline inference failed');return texts.map(vector)}}
  const service=createRagService({store,embeddings,config,logger})
  return {service,store,rows,chunks,manifests,calls:()=>calls,fail:()=>{fail=true},recover:()=>{fail=false},change:()=>{change=true}}
}
test('incremental indexing publishes once and skips unchanged documents without model work',async()=>{
  const f=fixture(),first=await f.service.index('alice');assert.equal(first.jobsSuccessfullyIndexed,1);assert.ok(first.embeddingsGenerated>0)
  const calls=f.calls(),second=await f.service.index('alice');assert.equal(second.jobsAlreadyIndexed,1);assert.equal(second.jobsSelected,0);assert.equal(f.calls(),calls)
  assert.ok(!f.chunks.has('b'))
})
test('dry-run reports pending work without model initialization or writes',async()=>{
  const f=fixture(),summary=await f.service.index('alice',{dryRun:true,limit:1});assert.equal(summary.jobsRequiringIndexing,1);assert.equal(f.calls(),0);assert.equal(f.chunks.size,0)
})
test('failed inference can resume and never publishes partial documents',async()=>{
  const f=fixture();f.fail();const failed=await f.service.index('alice');assert.equal(failed.failedJobs,1);assert.equal(failed.remainingPendingJobs,1);assert.equal(f.chunks.size,0)
  f.recover();assert.equal((await f.service.index('alice')).jobsSuccessfullyIndexed,1)
})
test('document changes replace chunks and reuse identical chunk embeddings',async()=>{
  const f=fixture();await f.service.index('alice');const old=f.chunks.get('a');f.rows[0].description+='\n\nAdditional qualifications\n\nKubernetes experience is preferred.';f.rows[0].stale=true
  const changed=await f.service.index('alice');assert.equal(changed.jobsSuccessfullyIndexed,1);assert.ok(changed.embeddingsReused>0);assert.notDeepEqual(f.chunks.get('a'),old)
})
test('concurrent source changes reject publication and remain pending',async()=>{
  const f=fixture();f.change();const run=await f.service.index('alice');assert.equal(run.changedDuringIndexing,1);assert.equal(run.jobsSuccessfullyIndexed,0);assert.equal(f.chunks.size,0);assert.equal(run.remainingPendingJobs,1)
})
test('force failures preserve the previously valid chunk generation',async()=>{
  const f=fixture();await f.service.index('alice');const saved=structuredClone(f.chunks.get('a'));f.fail();assert.equal((await f.service.index('alice',{force:true})).failedJobs,1);assert.deepEqual(f.chunks.get('a'),saved)
})
test('incomplete manifests are not ready and are repaired on the next run',async()=>{
  const f=fixture();await f.service.index('alice');f.chunks.get('a').pop();assert.equal((await f.service.status('alice')).pendingDocuments,1);await f.service.index('alice');assert.equal((await f.service.status('alice')).pendingDocuments,0)
})
test('explicit stale markers cause safe republication without regenerating unchanged vectors',async()=>{
  const f=fixture();await f.service.index('alice');const calls=f.calls();f.rows[0].stale=true;const run=await f.service.index('alice');assert.equal(run.jobsSuccessfullyIndexed,1);assert.equal(run.embeddingsGenerated,0);assert.equal(f.calls(),calls)
})
test('retrieval rejects invalid top-K/filter/query inputs before inference',()=>{
  for(const options of [{topK:0},{topK:21},{topK:'5'},{filters:{userId:'bob'}},{filters:{experienceLevel:'fresher-friendly'}},{arbitrary:true}])assert.throws(()=>retrievalOptions('query',options))
  for(const query of ['',null,'x'.repeat(2001)])assert.throws(()=>retrievalOptions(query))
  assert.throws(()=>indexingOptions({limit:501}));assert.throws(()=>indexingOptions({all:true}))
})
test('internal retrieval uses explicit owner and bounded filters without LLM calls',async()=>{
  const f=fixture();await f.service.index('alice');const retrieve=f.service.retrieve;assert.deepEqual(await retrieve('alice','backend',{topK:3,filters:{company:'Example'}}),[])
})
test('missing migration returns structured unavailable status rather than loading a model',async()=>{
  const service=createRagService({config,store:{status:async()=>{throw new Error('Private SQL error')}},embeddings:{tokenizer:()=>assert.fail()}})
  await assert.rejects(service.status('alice'),e=>e.status===503&&!e.message.includes('Private'))
})
test('owner advisory lock rejection always releases its database connection',async()=>{
  let released=false
  const store=createRagStore({connect:async()=>({query:async()=>({rows:[{locked:false}]}),release(){released=true}})},config)
  await assert.rejects(store.withOwner('alice',()=>assert.fail()),e=>e.status===409);assert.equal(released,true)
})
test('CLI requires a real-format owner and rejects all-user/default or ambiguous options',()=>{
  for(const args of [[],['--all'],['bad'],['u_1700000000000_alice','--all'],['u_1700000000000_alice','--limit','0'],['u_1700000000000_alice','--force','--force']])assert.throws(()=>parseIndexArgs(args))
  assert.deepEqual(parseIndexArgs(['u_1700000000000_alice','--limit','10','--dry-run']).options,{limit:10,dryRun:true,force:false})
})
test('CLI validates before loading services and closes both clients after failure',async()=>{
  await assert.rejects(runIndexCommand([],()=>assert.fail('No service load')))
  let closed=0
  await assert.rejects(runIndexCommand(['u_1700000000000_alice'],async()=>({service:{index:async()=>{throw new Error('offline')}},pool:{end:async()=>closed++},prisma:{$disconnect:async()=>closed++}})))
  assert.equal(closed,2)
})
test('status HTTP endpoint is authenticated, owner-scoped and never initializes inference',async t=>{
  const secret='offline-rag-status-secret-at-least-32-bytes',owner='u_1700000000000_alice';let calls=0
  const app=createApp({env:{JWT_SECRET:secret},prisma:{user:{findUnique:async()=>({id:owner,email:'offline@example.invalid'})}},ragService:{status:async id=>{assert.equal(id,owner);calls++;return {availableDocuments:3,indexedDocuments:1,pendingDocuments:2,validChunks:4,activeEmbeddingModel:config.model,embeddingDimension:384}}}})
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}))
  const url=`http://127.0.0.1:${server.address().port}/api/rag/status`
  assert.equal((await fetch(url)).status,401);assert.equal(calls,0)
  const response=await fetch(url,{headers:{Authorization:`Bearer ${accessToken(owner,secret)}`}});assert.equal(response.status,200);assert.equal((await response.json()).pendingDocuments,2);assert.equal(calls,1)
})
