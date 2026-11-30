// Explicit opt-in, fixed LOCAL target, read-only DB sessions, public existing job corpus only.
// Never generates with Groq or reads resume content. Cached model only; fetch is forbidden.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import dotenv from 'dotenv'
import pg from 'pg'
import {pipelineUserId} from '../src/utils/pipelineUser.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {ragConfig} from '../src/config/rag.js'
import {understandQuery,skillsIn} from '../src/services/queryIntent.js'
import {reviewEligibility,eligible} from '../src/services/jobEligibility.js'
if(process.argv[2]!=='--local-read-only')throw new Error('Use --local-read-only <userId> [--record]')
const owner=pipelineUserId(process.argv[3])
dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url))})
let target;try{target=new URL(process.env.DATABASE_URL)}catch{throw new Error('Invalid local database configuration')}
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'5433');assert.equal(target.pathname,'/ghostapply')
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:'-c default_transaction_read_only=on -c statement_timeout=10000'})
const config=ragConfig(),store=createHybridStore(pool,config),service=createHybridRag({config,store,getClient:async()=>{throw new Error('Live Groq forbidden during evaluation')}})
const network=globalThis.fetch;globalThis.fetch=()=>{throw new Error('Network forbidden during cached local evaluation')}
const snapshot=async()=> (await pool.query(`SELECT json_build_object('jobs',(SELECT count(*) FROM jobs),'chunks',(SELECT count(*) FROM job_document_chunks),
 'resumes',(SELECT count(*) FROM resumes),'jobEmbeddings',(SELECT count(*) FROM jobs WHERE embedding IS NOT NULL),'resumeEmbeddings',(SELECT count(*) FROM resumes WHERE embedding IS NOT NULL),
 'jobFingerprint',(SELECT md5(string_agg(md5(to_jsonb(j)::text),'' ORDER BY id)) FROM jobs j),
 'chunkFingerprint',(SELECT md5(string_agg(md5(to_jsonb(c)::text),'' ORDER BY id)) FROM job_document_chunks c)) AS result`)).rows[0].result
try{
 assert.equal((await pool.query('SHOW default_transaction_read_only')).rows[0].default_transaction_read_only,'on')
 const before=await snapshot(),baseline=JSON.parse(await readFile(new URL('../../../Session 03 Live Validation.json',import.meta.url),'utf8'))
 const corpus=(await pool.query('SELECT id AS "jobId",title,company,location,description,experiencelevel AS "experienceLevel",rolecategory AS "roleCategory",locationeligibility AS "locationEligibility" FROM jobs WHERE userid=$1 AND source=$2',[owner,'greenhouse'])).rows
 assert.equal(corpus.length,240)
 const current=new Map(corpus.map(j=>[j.jobId,j])),evaluations=[]
 for(const previous of baseline.retrieval.evaluations){
  const intent=understandQuery({query:previous.query}),started=performance.now(),result=await service.search(owner,{query:previous.query,limit:5})
  for(const job of result.jobs){assert.ok(current.has(job.jobId));assert.ok(eligible(current.get(job.jobId),intent.strict))}
  const dimensions={technicalRelevance:'not human-labeled; literal technology evidence reported per hit',roleRelevance:'not human-labeled; titles and stored categories reported',experienceSuitability:'deterministic conservative requirement checks; not guaranteed eligibility',geographicEligibility:'deterministic explicit location/remote checks; uncertainty preserved',evidenceQuality:'literal excerpts for manual review; no invented human labels'}
  const record={query:previous.query,constraints:intent.strict,dimensions,
   dense:{distinctJobs:previous.distinctJobs,results:previous.results.map(hit=>({jobId:hit.jobId,title:hit.title,similarity:hit.similarity})),experienceConstraintViolations:previous.results.filter(hit=>{const j=current.get(hit.jobId);return j&&!eligible(j,Object.fromEntries(Object.entries(intent.strict).filter(([k])=>['experienceLevel','maxExperienceYears','employmentType'].includes(k))))}).length,
   geographyConstraintViolations:previous.results.filter(hit=>{const j=current.get(hit.jobId);return j&&!eligible(j,Object.fromEntries(Object.entries(intent.strict).filter(([k])=>['locationEligibility','remote'].includes(k))))}).length},
   hybrid:{distinctJobs:result.jobs.length,mode:result.retrieval.mode,elapsedMs:Math.round(performance.now()-started),experienceConstraintViolations:0,geographyConstraintViolations:0,
    results:result.jobs.map(job=>({jobId:job.jobId,title:job.title,company:job.company,location:job.location,roleCategory:job.roleCategory,review:job.eligibilityReview,similarity:job.similarity,rrfScore:job.rrfScore,applicationUrl:job.applicationUrl,
     evidence:job.evidence.map(c=>({sourceId:c.sourceId,chunkId:c.chunkId,sectionLabel:c.sectionLabel,text:c.text,technologyCues:skillsIn(c.text)}))}))}}
  evaluations.push(record);console.log(JSON.stringify({query:record.query,denseDistinct:record.dense.distinctJobs,denseExperienceViolations:record.dense.experienceConstraintViolations,hybridDistinct:record.hybrid.distinctJobs,hybridTitles:record.hybrid.results.map(j=>j.title),elapsedMs:record.hybrid.elapsedMs}))
 }
 const others=(await pool.query('SELECT id FROM users WHERE id<>$1',[owner])).rows
 for(const user of others)assert.equal((await service.search(user.id,{query:'Python backend'})).jobs.length,0)
 const plan=(await pool.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT c.id FROM job_document_chunks c JOIN jobs j ON j.id=c.jobid WHERE j.userid=$1 AND to_tsvector('english',c.content) @@ websearch_to_tsquery('english','python OR postgresql')`,[owner])).rows[0]['QUERY PLAN'][0]
 const disagreements=corpus.map(job=>({jobId:job.jobId,title:job.title,stored:job.experienceLevel,review:reviewEligibility(job)})).filter(row=>row.stored!==row.review.experience)
 assert.deepEqual(await snapshot(),before)
 const report={checkedAt:new Date().toISOString(),mode:'actual cached MiniLM + live existing corpus; all DB connections default read-only; NO Groq or resume content',before,after:await snapshot(),evaluations,classifierReview:{corpus:corpus.length,experienceDisagreements:disagreements},otherUsersTested:others.length,otherOwnerResults:0,
  keywordPlan:{planningMs:plan['Planning Time'],executionMs:plan['Execution Time'],actualRows:plan.Plan['Actual Rows'],indexDecision:'No GIN migration: measured current small corpus; repeat benchmark before growth'},rssMB:process.memoryUsage().rss/1048576,maxRssMB:process.resourceUsage().maxRSS/1024,networkRequests:0,liveGroqRequests:0}
 if(process.argv[4]==='--record')await writeFile(new URL('../../docs/SESSION_04_RETRIEVAL.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({preservation:'exact job/chunk fingerprints and counts unchanged',keywordPlan:report.keywordPlan,experienceDisagreements:disagreements.length,otherUsersTested:others.length,liveGroqRequests:0,maxRssMB:report.maxRssMB}))
}finally{globalThis.fetch=network;await pool.end()}
