// Explicit, bounded local recovery. Never reads .env or a production connection.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import dotenv from 'dotenv'
import pg from 'pg'
const settings=dotenv.parse(await readFile(new URL('../../.env.v4.local',import.meta.url),'utf8'))
const target=new URL(settings.DATABASE_URL)
if(target.hostname!=='127.0.0.1'||target.port!=='5434'||target.pathname!=='/ghostapply_v4_personal'||settings.NODE_ENV!=='development')throw Error('Expected isolated personal local database only')
if(!process.argv.includes('--apply'))throw Error('Use --apply --user-id <existing local account id>; no production changes or applications are performed')
const owner=process.argv[process.argv.indexOf('--user-id')+1]
if(!owner||!/^u_[a-zA-Z0-9_]+$/.test(owner))throw Error('An existing local account id is required')
Object.assign(process.env,settings)
const pool=new pg.Pool({connectionString:target.href,max:3})
const {createQueryDiscovery}=await import('../services/queryDiscovery.js')
const {createMatchAgent}=await import('../services/matchAgent.js')
const {createMatchStore}=await import('../db/matches.js')
const {createRagService}=await import('../services/rag.js')
const {ragConfig}=await import('../config/rag.js')
const config=ragConfig(),store=createMatchStore(pool,config),matcher=createMatchAgent({pool,config})
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
await mkdir('.cache/recovery',{recursive:true})
const before=await store.context(owner),beforeHash=digest(before)
await writeFile('.cache/recovery/preserved-context-before.json',JSON.stringify(before))
const outputs=[]
try{
 const service=createQueryDiscovery({pool,onComplete:(user,id)=>matcher.huntCompleted(user,id)})
 let cursor=0
 for(let batch=0;!process.argv.includes('--rematch-only')&&batch<3&&cursor!==null;batch++){
  const result=await service.search(owner,{query:'Fresher software engineering jobs in India',cursor})
  outputs.push(result);await writeFile('.cache/recovery/live-discovery-results.json',JSON.stringify(outputs,null,2))
  console.log(JSON.stringify({event:'live_discovery',batch:batch+1,sources:result.sources,newJobs:result.inserted,opportunities:result.opportunities.map(j=>({company:j.company,title:j.title,location:j.location,assessment:j.assessment,url:j.applicationUrl})),nextCursor:result.nextCursor}))
  cursor=result.nextCursor
 }
 const indexed=await createRagService({pool,config}).index(owner,{limit:60})
 console.log(JSON.stringify({event:'local_evidence_indexing',indexed:indexed.jobsSuccessfullyIndexed,pending:indexed.remainingPendingJobs,failed:indexed.failedJobs}))
 await matcher.enqueue(owner,'matching_recovery');await matcher.drain()
 const result=await matcher.list(owner,{category:'all',page:1})
 await writeFile('.cache/recovery/recovered-matches.json',JSON.stringify(result,null,2))
 const afterHash=digest(await store.context(owner))
 if(beforeHash!==afterHash)throw Error('Saved candidate/resume/preferences changed during recovery; inspect before continuing')
 console.log(JSON.stringify({event:'recovery_complete',profileResumePreferencesUnchanged:true,algorithm:result.algorithm,total:result.total,run:result.run,matches:result.matches.map(j=>({id:j.id,jobId:j.jobId,company:j.company,title:j.title,score:j.score,eligibility:j.eligibility,roleMethod:j.explanation.roleAssessment.method,url:j.applicationUrl}))}))
}finally{await matcher.close();await pool.end()}
