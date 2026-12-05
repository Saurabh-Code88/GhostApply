// Synthetic component timing, cached local model, no DB or outbound network.
import {monitorEventLoopDelay} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import * as chunking from '../src/services/jobDocuments.js'
import {ragConfig} from '../src/config/rag.js'
import {selectQualificationPassages,selectEligibilityEvidence} from '../src/services/qualificationEvidence.js'
import {reviewEligibility} from '../src/services/jobEligibility.js'
const histogram=monitorEventLoopDelay({resolution:20});histogram.enable()
const samples=[]
const measure=async(name,work)=>{
 await new Promise(r=>setTimeout(r,100));histogram.reset()
 const at=performance.now(),cpu=process.cpuUsage(),result=await work()
 const wallMs=performance.now()-at,used=process.cpuUsage(cpu)
 await new Promise(r=>setTimeout(r,100))
 samples.push({name,wallMs,cpuMs:(used.user+used.system)/1000,eventLoopMaxMs:histogram.max/1e6})
 return result
}
const config=ragConfig({}),embedding=createRagEmbeddings({config})
const tokenizer=await measure('cached_model_and_tokenizer_initialization',()=>embedding.tokenizer())
const description='Minimum eligibility criteria\n2027 graduates only\nRequired qualifications\n'+('Python backend API engineering and SQL development skills are required.\n'.repeat(120))
const sync=await measure('synchronous_chunking',()=>chunking.chunkDocument(description,tokenizer,config))
// Historical candidate images still export the experimental driver. Current
// source reverted it; retain this diagnostic without reintroducing runtime code.
let chunksIdentical=null
if(chunking.chunkDocumentAsync){
 const cooperative=await measure('cooperative_chunking',()=>chunking.chunkDocumentAsync(description,tokenizer,config))
 assert.deepEqual(sync,cooperative);chunksIdentical=true
}
const job={jobId:'synthetic',title:'Software Engineering Intern',company:'Rubrik',location:'Bengaluru, India',description,experienceLevel:'internship',employmentType:'internship'}
const chunks=sync.map(c=>({...c,text:c.content,chunkId:'chunk-'+c.chunkIndex,jobId:'synthetic'}))
await measure('eligibility_review',()=>reviewEligibility(job))
await measure('qualification_passage_selection',()=>selectQualificationPassages(description,chunks,['Python']))
await measure('eligibility_evidence_selection',()=>selectEligibilityEvidence(job,chunks))
await measure('short_query_inference',()=>embedding.embed('Find internships at Rubrik in India.'))
console.log(JSON.stringify({passed:true,node:process.version,samples,chunksIdentical,chunkCount:sync.length,networkRequests:0},null,2))
