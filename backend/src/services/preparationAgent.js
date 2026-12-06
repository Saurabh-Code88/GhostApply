import {createPreparationStore} from '../db/preparation.js'
import {createMatchAgent} from './matchAgent.js'
import {createCareerTransport,publicCareerUrl} from './careerTransport.js'
import {extractCompanyPage,companyResearchKey,unknownCompany,jobResearchEvidence,researchHash} from './companyResearch.js'
import {createGroundedDrafts,validatePreparationOptions,validateDraftEdits,exportResume,PACKAGE_ALGORITHM} from './applicationDrafts.js'
import {createPreparationLlm} from './preparationLlm.js'
import {HttpError} from '../utils/httpError.js'
const safeCodes=new Set(['RATE_LIMITED','NETWORK','TIMEOUT','ROBOTS_DENIED','RESTRICTED','UNSAFE_URL','TOO_LARGE','REQUEST_BUDGET','CURRENT_SHORTLIST_REQUIRED','JOB_CHANGED','CONTEXT_CHANGED','UNSUPPORTED_PROJECT_CLAIM','CANCELLED'])
export function createPreparationAgent({pool,store=createPreparationStore(pool),matcher=createMatchAgent({pool}),transportFactory=createCareerTransport,llm=createPreparationLlm(),logger=console}={}){
 let running=null,stopped=false,recoveryTimer,current,controller,generation=0
 const ready=async()=>{if(!await store.available())throw new HttpError(503,'PREPARATION_MIGRATION_REQUIRED','Research/Application workspaces require the reviewed local migration')}
 async function company(owner,job,options,signal){
  const previous=options.website?null:await store.previousCompany(owner,job.id)
  const website=options.website?publicCareerUrl(options.website).href:previous?.company===job.company?publicCareerUrl(previous.website).href:null,key=companyResearchKey(job,website),old=await store.company(owner,key)
  if(old&&!options.refresh&&new Date(old.expiresat)>new Date())return {key,website:old.website,facts:old.facts,fingerprint:old.fingerprint,expiresAt:old.expiresat,cached:true}
  let facts=unknownCompany()
  if(website){const transport=transportFactory({signal,maxRequests:6,maxBytes:4*1024*1024});try{const page=await transport.page(website);facts=extractCompanyPage(page.text,page.url)}catch(e){if(signal.aborted)throw Object.assign(Error(),{code:'CANCELLED'});facts={...facts,website:{url:website,status:'fetch_unverified'},fetchFailure:safeCodes.has(e.code)?e.code:'NETWORK',unknowns:['Confirmed website could not be read; no facts were inferred or access restrictions bypassed.']}}finally{transport.close()}}
  const fingerprint=researchHash({...facts,source:facts.source?{url:facts.source.url,kind:facts.source.kind}:null})
  return {key,website,facts,fingerprint,expiresAt:new Date(Date.now()+(facts.fetchFailure?60000:7*86400000)),cached:false}
 }
 async function work(){if(!await store.available())return;const c=await pool.connect();let locked=false
  try{locked=(await c.query("SELECT pg_try_advisory_lock(hashtext('research-preparation'),1) locked")).rows[0].locked;if(!locked)return
   for(;;){if(stopped)break;const next=await store.next(c);if(!next)break;const run=await store.claim(c,next);if(!run)continue
    if(run.attempts>3){await c.query("UPDATE preparation_runs SET status='failed',failurecode='RECOVERY_EXHAUSTED',finishedat=now(),leasetoken=NULL,leaseuntil=NULL WHERE id=$1",[run.id]);continue}
    current=run;controller=new AbortController();const deadline=setTimeout(()=>controller.abort(),Math.max(1,new Date(run.deadlineat)-Date.now()))
    try{for(const item of await store.items(c,run)){
     if(stopped||controller.signal.aborted||!await store.isActive(c,run))break
     try{const context=await matcher.context(run.userid),job=await store.job(run.userid,item.jobid,context.version),co=await company(run.userid,job,run.options,controller.signal),role=jobResearchEvidence(job),fingerprint=researchHash({job:job.jobhash,company:co.fingerprint,algorithm:'research-v1',useLlm:Boolean(run.options.useLlm)})
      if(run.kind==='research'&&run.options.useLlm){const cached=await store.cachedResearch(run.userid,job.id,fingerprint);if(cached?.evidence?.role?.synthesis)role.synthesis=cached.evidence.role.synthesis;else{const bank={opening:co.facts.overview.map(f=>f.value).join('\n')||'Company overview unknown.',skills:co.facts.technologyStack.map(f=>f.value).join('\n')||'Company technology stack unknown.',experience:co.facts.industry.map(f=>f.value).join('\n')||'Industry unknown.',projects:co.facts.products.map(f=>f.value).join('\n')||'Products/services unknown.',closing:'Role responsibilities: '+role.responsibilities.slice(0,3).map(f=>f.text).join(' ')};const result=await llm(run.userid,{bank,summary:Object.values(bank).join('\n'),warning:'Source-stated facts only; unknown fields require verification.'},{signal:controller.signal,useLlm:true,kind:'research'});role.synthesis={text:result.summary,generation:result.generation}}}
      let pkg=null
      if(run.kind==='prepare'){
       if(!context.resume.trim())throw new HttpError(404,'RESUME_NOT_FOUND','Upload a readable resume before preparing applications')
       const name=(await pool.query('SELECT name FROM users WHERE id=$1',[run.userid])).rows[0]?.name
       const grounded=createGroundedDrafts({job,context:{...context,name},match:{eligibility:job.eligibility,explanation:job.explanation},research:{company:co.facts,role},options:run.options})
       const inputHash=researchHash({algorithm:PACKAGE_ALGORITHM,context:context.version,name,job:job.jobhash,research:fingerprint,tone:run.options.tone,instructions:run.options.instructions??'',projects:run.options.projectQuotes??[],useLlm:Boolean(run.options.useLlm)})
       const cached=await store.cachedPackage(run.userid,job.id,inputHash)
       const output=cached?{drafts:cached.generated,generation:cached.generation}:await llm(run.userid,grounded,{signal:controller.signal,useLlm:run.options.useLlm})
       validateDraftEdits(output.drafts)
       pkg={hash:inputHash,contextVersion:context.version,drafts:output.drafts,generation:output.generation,evidence:{warning:grounded.warning,conflicts:grounded.conflicts,unknowns:grounded.unknowns,sourceFacts:grounded.sourceFacts,research:{company:co.facts,role},match:{id:job.matchid,eligibility:job.eligibility,explanation:job.explanation},userReviewNotes:grounded.instructions,limitations:grounded.limitations}}
       if((await matcher.context(run.userid)).version!==context.version)throw new HttpError(409,'CONTEXT_CHANGED','Candidate information changed; retry with a current match')
      }
      if(controller.signal.aborted)throw Object.assign(Error(),{code:'CANCELLED'})
      await store.persist(c,run,job,co,role,fingerprint,pkg)
     }catch(error){await store.failItem(c,run,item.jobid,safeCodes.has(error.code)?error.code:'PREPARATION_FAILED')}
    }
    if(!stopped){if(controller.signal.aborted)for(const i of await store.items(c,run))await store.failItem(c,run,i.jobid,'CANCELLED');await store.finish(c,run)}
    }finally{clearTimeout(deadline);current=null;controller=null}
   }
   const lease=(await c.query("SELECT min(leaseuntil) wake FROM preparation_runs WHERE status='running' AND leaseuntil>now()")).rows[0]?.wake
   if(lease&&!stopped){recoveryTimer=setTimeout(wake,Math.max(10,new Date(lease)-Date.now()+20));recoveryTimer.unref?.()}
  }finally{if(locked)await c.query("SELECT pg_advisory_unlock(hashtext('research-preparation'),1)").catch(()=>{});c.release()}
 }
 function wake(){generation++;if(stopped||running)return;const before=generation;running=work().catch(()=>logger.warn(JSON.stringify({event:'preparation_worker',status:'unavailable'}))).finally(()=>{running=null;if(!stopped&&generation!==before)wake()})}
 return {start:wake,wake,
  async create(owner,body){await ready();if(!body||Object.keys(body).some(k=>!['kind','jobIds','options','requestKey'].includes(k))||!['research','prepare'].includes(body.kind)||!Array.isArray(body.jobIds)||body.jobIds.length<1||body.jobIds.length>8||body.jobIds.some(id=>typeof id!=='string'||id.length>100)||new Set(body.jobIds).size!==body.jobIds.length||typeof body.requestKey!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(body.requestKey))throw new HttpError(400,'INVALID_PREPARATION','Select one to eight saved jobs and an idempotency key')
   const options=validatePreparationOptions(body.options);if(options.website)publicCareerUrl(options.website);if(options.useLlm&&body.jobIds.length>2)throw new HttpError(400,'LLM_BATCH_LIMIT','Optional generation is limited to two explicitly selected jobs per run')
   const context=await matcher.context(owner),selected=[];for(const id of body.jobIds)selected.push(await store.job(owner,id,context.version));if(options.website&&new Set(selected.map(j=>j.company)).size>1)throw new HttpError(400,'WEBSITE_BATCH_SCOPE','An official website may be shared only across jobs from the same company; research different companies separately')
   const r=await store.enqueue(owner,body.kind,[...body.jobIds].sort(),options,body.requestKey);wake();return {id:r.id,status:r.status,selected:r.selected}
  },
  async selected(owner){await ready();return store.selected(owner,(await matcher.context(owner)).version)},
  async run(owner,id){await ready();return store.run(owner,id)},
  async cancel(owner,id){await ready();const r=await store.cancel(owner,id);if(current?.id===id)controller?.abort();return r},
  async researches(owner){await ready();return store.researches(owner)},
  async packages(owner){await ready();return store.packages(owner)},
  async package(owner,id){await ready();const r=await store.package(owner,id);return {...r,stale:r.contextversion!==(await matcher.context(owner)).version||r.jobhash!==r.currentjobhash}},
  async edit(owner,id,body){await ready();if(!body||Object.keys(body).some(k=>!['revision','drafts','reviewStatus'].includes(k))||!Number.isInteger(body.revision)||body.revision<1||body.reviewStatus&&!['draft','reviewed','ready','archived'].includes(body.reviewStatus))throw new HttpError(400,'INVALID_DRAFT','Provide the current revision and supported edits/status');if(body.drafts)validateDraftEdits(body.drafts);return store.edit(owner,id,body.revision,body.drafts??{},body.reviewStatus)},
  async reset(owner,id,body){await ready();if(!body||Object.keys(body).some(k=>!['revision','confirmed'].includes(k))||body.confirmed!==true||!Number.isInteger(body.revision))throw new HttpError(409,'EDIT_RESET_CONFIRMATION_REQUIRED','Explicit confirmation and current revision are required to discard user edits');return store.edit(owner,id,body.revision,{},undefined,true)},
  async export(owner,id,format){const p=await this.package(owner,id),text=p.eligibility==='confirmed_conflict'&&!p.drafts.tailoredResume.includes(p.evidence.warning)?p.drafts.tailoredResume+'\n\nEligibility review: '+p.evidence.warning:p.drafts.tailoredResume;return exportResume(text,format)},
  async drain(){while(running)await running},
  async close(){stopped=true;clearTimeout(recoveryTimer);controller?.abort();await running}
 }
}
