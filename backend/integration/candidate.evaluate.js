// Existing public job corpus only. Never reads resume content or writes to this database.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
import {ragConfig} from '../src/config/rag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createRagService} from '../src/services/rag.js'
import {selectQualificationPassages} from '../src/services/qualificationEvidence.js'
import {analyzeCandidate} from '../src/services/candidateEligibility.js'
if(process.argv[2]!=='--local-read-only')throw Error('Use --local-read-only')
const environment=dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8')),url=new URL(environment.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5433');assert.equal(url.pathname,'/ghostapply')
const pool=new pg.Pool({connectionString:url.href,options:'-c default_transaction_read_only=on -c statement_timeout=10000'}),network=globalThis.fetch
globalThis.fetch=()=>{throw Error('External network forbidden')}
const queries=['Find entry-level software engineering jobs in India.','Find junior backend and full stack developer jobs requiring 0–2 years of experience.','Find software engineering internships in India.','Find entry-level QA and software testing jobs in India.']
try{
 const owner=(await pool.query("SELECT userid FROM jobs WHERE source='greenhouse' AND userid IS NOT NULL GROUP BY userid ORDER BY count(*) DESC LIMIT 1")).rows[0].userid
 const config=ragConfig({}),store=createHybridStore(pool,config),service=createHybridRag({pool,store,config,environment:{},getClient:()=>assert.fail('No Groq')})
 // Preserve the recorded baseline already checked into the companion report; no ignored cache is required.
 const baseline=JSON.parse(await readFile(new URL('../../docs/SESSION_06C_EVALUATION.json',import.meta.url),'utf8'))
 const status=await createRagService({pool,config}).status(owner),after=[]
 for(const query of queries){const started=performance.now(),r=await service.search(owner,{query,limit:10});after.push({query,constraints:r.intent.strict,mode:r.retrieval.mode,elapsedMs:performance.now()-started,eligibleCandidates:r.retrieval.eligibleCandidates,jobs:r.jobs.map(j=>({title:j.title,company:j.company,url:j.applicationUrl,roleCategory:j.roleCategory,evidencePassages:j.evidence.length})),displayedQualifications:r.evidenceSummary.qualificationEvidence.length})}
 const jobs=await store.eligibleJobs(owner,{}),targets=jobs.filter(j=>/^(?:Software Engineer \((?:CPD|UI)\) - Winter Intern|QA Scientist - Hyderabad|Trade Operations Engineer|\[Backend, Onsite\] Software Engineering Intern|Machine Learning Intern|Software Development Engineer Intern)$/.test(j.title))
 assert.equal(targets.length,7)
 const chunks=await store.passages(owner,targets),synthetic={confirmed:{graduationYear:2026,degree:'Bachelor',fieldOfStudy:'Computer Science',cgpa:{value:7.5,scale:10},professionalExperienceYears:0,internshipExperienceMonths:0,onsiteAvailable:false,internshipAvailable:false,confirmedSkills:['Python','React']}}
 const candidateEvaluations=targets.map(j=>{const passages=selectQualificationPassages(j.description,chunks.filter(c=>c.jobId===j.jobId));const records=passages.flatMap(c=>c.facts.map(f=>({...f,jobTitle:j.title,sourceIds:[c.chunkId]})));return {title:j.title,company:j.company,url:j.applicationUrl,analysis:analyzeCandidate(records,synthetic),sources:passages.map(c=>({chunkId:c.chunkId,documentHash:c.documentHash,text:c.text}))}})
 const before=baseline.before
 const report={checkedAt:new Date().toISOString(),mode:'Actual cached MiniLM query inference and read-only stored public employer corpus; synthetic candidate facts only, never saved; no resume read, provider fetch, Groq or indexing',status,before,after,syntheticCandidate:synthetic.confirmed,candidateEvaluations,maxRssMiB:process.resourceUsage().maxRSS/1024,liveProviderCalls:0,liveGroqCalls:0,existingDatabaseWrites:0}
 await writeFile(new URL('../../docs/SESSION_06C_EVALUATION.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({status,after:after.map(r=>({query:r.query,count:r.jobs.length,elapsedMs:r.elapsedMs})),candidateEvaluations:candidateEvaluations.map(j=>({title:j.title,status:j.analysis.status,conflicts:j.analysis.conflicts.map(c=>c.field),unknowns:j.analysis.unknowns.length})),maxRssMiB:report.maxRssMiB},null,2))
}finally{globalThis.fetch=network;await pool.end()}
