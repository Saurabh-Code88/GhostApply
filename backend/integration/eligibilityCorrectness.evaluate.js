import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
import {ragConfig} from '../src/config/rag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {qualificationClauses,selectQualificationPassages} from '../src/services/qualificationEvidence.js'
import {createRagStore} from '../src/db/rag.js'
import {analyzeCandidate} from '../src/services/candidateEligibility.js'
if(process.argv[2]!=='--local-read-only')throw Error('Use --local-read-only')
const env=dotenv.parse(await readFile('.env','utf8')),url=new URL(env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5433');assert.equal(url.pathname,'/ghostapply')
const pool=new pg.Pool({connectionString:url.href,options:'-c default_transaction_read_only=on -c statement_timeout=10000'})
globalThis.fetch=()=>{throw Error('No external calls')}
try{
 const owner=(await pool.query("SELECT userid FROM jobs WHERE source='greenhouse' GROUP BY userid ORDER BY count(*) DESC LIMIT 1")).rows[0].userid
 const config=ragConfig({}),store=createHybridStore(pool,config)
 // No real candidate or resume read. All confirmed facts in this experiment are synthetic.
 const profile={confirmed:{graduationYear:2026,degree:'Bachelor',fieldOfStudy:'Computer Science',onsiteAvailable:true,internshipAvailable:true,professionalExperienceYears:0,internshipExperienceMonths:0,confirmedSkills:['React','Python']},updatedAt:'synthetic'}
 const service=createHybridRag({store:{...store,resume:async()=>null},config,environment:{},candidateProfiles:{get:async()=>profile},getClient:()=>assert.fail('No Groq')})
 const results=[]
 const currentJobs=await store.eligibleJobs(owner,{})
 for(const [limit,filters] of [[5,{}],[10,{}],[10,{company:'Rubrik'}]]){
  const started=performance.now(),r=await service.search(owner,{query:'Find software engineering internships in India.',useResume:true,limit,filters})
  const selected=currentJobs.filter(j=>r.jobs.some(hit=>hit.jobId===j.jobId)),proof=await store.passages(owner,selected)
  for(const job of r.jobs)for(const requirement of job.candidateEligibility.requirements)for(const id of requirement.sourceIds){const source=r.sources.find(s=>s.sourceId===id&&s.jobId===job.jobId);assert.ok(source);assert.ok(proof.some(c=>c.chunkId===source.chunkId&&c.jobId===job.jobId&&c.documentHash===source.documentHash&&c.text.includes(requirement.evidence)))}
  for(const job of r.jobs.filter(j=>j.company==='Rubrik'))assert.ok(job.candidateEligibility.conflicts.some(c=>c.field==='graduationYear'&&c.sourceIds.length))
  results.push({limit,filters,elapsedMs:performance.now()-started,jobs:r.jobs.map(j=>({title:j.title,company:j.company,status:j.candidateEligibility.status,requirements:j.candidateEligibility.requirements,qualificationPassages:j.evidence.map(c=>({chunkId:c.chunkId,chunkIndex:c.chunkIndex,chars:c.text.length})),eligibilityPassages:j.eligibilityEvidence?.map(c=>({chunkId:c.chunkId,chunkIndex:c.chunkIndex}))})),sources:r.sources})
 }
 const jobs=(await store.eligibleJobs(owner,{company:'Rubrik'})).filter(j=>/Winter Intern/.test(j.title)),chunks=await store.passages(owner,jobs)
 const direct=jobs.map(j=>{const p=selectQualificationPassages(j.description,chunks.filter(c=>c.jobId===j.jobId));return {title:j.title,cohortClauses:qualificationClauses(j.description,{completeSource:true}).filter(f=>/2027 graduates/.test(f.text)),direct:analyzeCandidate(p.flatMap(c=>c.facts.map(f=>({...f,sourceIds:[c.chunkId]}))),profile)}})
 const path=new URL('../../docs/SESSION_06C_1_VALIDATION.json',import.meta.url)
 let before
 try{before=JSON.parse(await readFile(path,'utf8')).before}catch{before=JSON.parse(await readFile('.cache/s06c1-before.json','utf8')).results}
 const output={checkedAt:new Date().toISOString(),mode:'Read-only stored public employer documents; synthetic profile; no saved candidate/resume reads, writes, provider fetching or Groq',status:await createRagStore(pool,config).status(owner),syntheticCandidate:profile.confirmed,before,after:results,direct,maxRssMiB:process.resourceUsage().maxRSS/1024,allReturnedRequirementCitationsVerified:true,liveProviderCalls:0,liveGroqCalls:0,existingDatabaseWrites:0}
 await writeFile(path,JSON.stringify(output,null,2)+'\n')
 console.log(JSON.stringify({results:results.map(r=>({limit:r.limit,filters:r.filters,jobs:r.jobs.map(j=>({title:j.title,status:j.status,cohortChecks:j.requirements.filter(f=>f.field==='graduationYear')}))})),direct:direct.map(j=>({title:j.title,status:j.direct.status}))},null,2))
}finally{await pool.end()}
