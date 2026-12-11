import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto'
import {createWorkflowStore} from '../db/workflow.js'
import {automationConfig,defaultAutomation,nextSchedule,autoSelectable,trackerPatch} from './automationPolicy.js'
import {HttpError} from '../utils/httpError.js'
const terminal=s=>['succeeded','partial','failed','cancelled'].includes(s),hash=s=>createHash('sha256').update(s).digest('hex')
export function createWorkflowAgent({pool,hunts,matcher,preparation,indexer,store=createWorkflowStore(pool),now=()=>new Date(),logger=console,pollMs=3000,recurringEnabled=true}={}){
 let stopped=false,running=null,timer=null,scheduleTimer=null,generation=0,scheduling=null
 const ready=async()=>{if(!await store.available())throw new HttpError(503,'WORKFLOW_MIGRATION_REQUIRED','Tracker/automation requires the separately approved local migration')}
 async function childCancel(r){for(const [service,id]of [[hunts,r.huntid],[matcher,r.matchid],[preparation,r.researchid],[preparation,r.preparationid]])if(id)try{await service.cancel(r.userid,id)}catch{}}
 async function startChild(r,field,create,service){const child=await create();if(!await store.update(r,{[field]:child.id}))await service.cancel(r.userid,child.id).catch(()=>{});return child}
 async function step(r){
  const owner=r.userid,c=r.config,counters={...r.counters},update=changes=>store.update(r,changes)
  if(r.stage==='hunt'){
   if(!r.huntid){const ids=await store.sources(owner,c);return startChild(r,'huntid',()=>hunts.create(owner,{sourceIds:ids,requestKey:'workflow-'+r.id+'-hunt'}),hunts)}
   const h=await hunts.get(owner,r.huntid);if(!terminal(h.status))return update({});
   if(['failed','cancelled'].includes(h.status))throw new HttpError(409,'HUNT_FAILED','Hunt did not produce a successful observation')
   counters.companiesChecked=h.sources.length;counters.successfulSources=h.sources.filter(s=>s.status==='succeeded').length;counters.failedSources=h.sources.filter(s=>s.status!=='succeeded').length;counters.newVacancies=h.sources.reduce((n,s)=>n+(s.progress?.inserted??0),0);counters.updatedVacancies=h.sources.reduce((n,s)=>n+(s.progress?.updated??0),0);counters.partial=h.status==='partial';indexer?.wake();
   return update({stage:'match',stageattempts:0,counters})
  }
  if(r.stage==='match'){
   if(!r.matchid){const prior=(await store.q('SELECT id FROM match_runs WHERE userid=$1 AND reason=$2 ORDER BY createdat DESC LIMIT 1',[owner,'workflow:'+r.id])).rows[0];return startChild(r,'matchid',async()=>prior??await matcher.enqueue(owner,'workflow:'+r.id),matcher)}
   const m=await matcher.run(owner,r.matchid);if(!terminal(m.status))return update({});if(['failed','cancelled'].includes(m.status))throw new HttpError(409,'MATCH_FAILED','Matching did not complete');counters.partial||=m.status==='partial';return update({stage:'select',stageattempts:0,counters})
  }
  if(r.stage==='select'){
   const context=await matcher.context(owner),matches=await store.selection(owner,context.version,r.huntid),selected=matches.filter(m=>autoSelectable(m,c.minScore)).slice(0,c.maxShortlist)
   counters.contextVersion=context.version;counters.compatibleMatches=matches.filter(m=>m.eligibility==='compatible').length;counters.needsVerification=matches.filter(m=>m.eligibility==='needs_verification').length;counters.confirmedConflicts=matches.filter(m=>m.eligibility==='confirmed_conflict').length;counters.selected=selected.length
   for(const m of selected){await matcher.review(owner,m.id,'saved');await store.addTracker(owner,m.jobid,null,true)}
   return update({stage:c.autoResearch&&selected.length?'research':'review',stageattempts:0,selected:selected.map(m=>m.jobid),counters})
  }
  if(['research','prepare'].includes(r.stage)){
   const context=await matcher.context(owner);if(context.version!==counters.contextVersion)throw new HttpError(409,'CONTEXT_CHANGED','Candidate information changed; start a fresh workflow')
   const eligible=new Set((await store.selection(owner,context.version,r.huntid)).filter(m=>autoSelectable(m,c.minScore)).map(m=>m.jobid)),ids=r.selected.filter(id=>eligible.has(id)).slice(0,r.stage==='research'?c.researchBudget:c.draftingBudget),field=r.stage==='research'?'researchid':'preparationid'
   if(!ids.length)return update({stage:'review',stageattempts:0})
   if(!r[field])return startChild(r,field,()=>preparation.create(owner,{kind:r.stage==='research'?'research':'prepare',jobIds:ids,options:{useLlm:false},requestKey:'workflow-'+r.id+'-'+r.stage}),preparation)
   const p=await preparation.run(owner,r[field]);if(!terminal(p.status))return update({});counters.partial||=p.status!=='succeeded'||p.items.some(i=>i.failurecode)
   if(r.stage==='research'){counters.researchedJobs=p.items.filter(i=>i.status==='done').length;counters.researchedCompanies=Number((await store.q('SELECT count(DISTINCT c.companykey)::int n FROM preparation_items i JOIN job_research r ON r.id=i.researchid AND r.userid=i.userid JOIN company_research c ON c.id=r.companyresearchid AND c.userid=r.userid WHERE i.runid=$1 AND i.userid=$2 AND c.facts->>\'source\' IS NOT NULL',[p.id,owner])).rows[0].n);return update({stage:c.autoPrepare&&p.status!=='cancelled'?'prepare':'review',stageattempts:0,counters})}
   counters.preparedPackages=p.items.filter(i=>i.packageid&&i.status==='done').length
   for(const i of p.items.filter(i=>i.packageid&&i.status==='done')){const entry=await store.addTracker(owner,i.jobid,i.packageid,true);if(!entry.packageid&&['discovered','shortlisted','preparing'].includes(entry.status))await store.editTracker(owner,entry.id,{revision:entry.revision,packageId:i.packageid,status:'preparing'})}
   return update({stage:'review',stageattempts:0,counters})
  }
  const committed=await update({status:counters.partial?'partial':'succeeded',finishedat:now(),counters})
  if(committed)await store.notification(pool,owner,'workflow:'+r.id,'workflow','Workflow ready for human review','automation',r.id,counters)
  return committed
 }
 async function work(){if(!await store.available())return
  const expired=(await store.q("UPDATE workflow_runs SET status='failed',failurecode='DEADLINE',finishedat=now(),leasetoken=NULL,leaseuntil=NULL WHERE status IN ('queued','running') AND deadlineat<=now() RETURNING *")).rows;for(const r of expired){await childCancel(r);await store.notification(pool,r.userid,'workflow:'+r.id,'failure','Workflow execution deadline exceeded','automation',r.id)}
  const r=await store.claim();if(r)try{await step(r)}catch(e){const retry=['HUNT_BUSY','HUNT_ALREADY_ACTIVE','PREPARATION_BUSY','STORAGE_FAILED','40001','40P01','55P03','57014'].includes(e.code)&&r.stageattempts<2,code=/^[A-Z0-9_]{1,50}$/.test(e.code??'')?e.code:'WORKFLOW_FAILED';const committed=await store.update(r,retry?{stageattempts:r.stageattempts+1,failurecode:code}:{status:'failed',failurecode:code,finishedat:now()});if(committed&&!retry)await store.notification(pool,r.userid,'workflow:'+r.id,'failure','Workflow needs attention','automation',r.id,{code})}
  await store.collect();const active=await store.active();if(active&&!stopped){clearTimeout(timer);timer=setTimeout(wake,Math.max(pollMs,active.leaseuntil?new Date(active.leaseuntil)-now()+10:0));timer.unref?.()}
 }
 function wake(){generation++;if(stopped||running)return;const before=generation;running=work().catch(()=>logger.warn(JSON.stringify({event:'workflow',status:'unavailable'}))).finally(()=>{running=null;if(!stopped&&generation!==before)wake()})}
 async function tick(owner=null){if(!recurringEnabled)return {started:0};await ready();if(await store.active())return {started:0};let started=0
  await store.tx(async db=>{const row=(await db.query('SELECT * FROM automation_settings WHERE enabled AND nextat<=$1 AND ($2::text IS NULL OR userid=$2) ORDER BY nextat FOR UPDATE SKIP LOCKED LIMIT 1',[now(),owner])).rows[0];if(!row)return;const config=automationConfig(row.config);let sourceError=null;try{await store.sources(row.userid,config)}catch(e){if(!['SOURCE_UNAVAILABLE','NO_ENABLED_SOURCES'].includes(e.code))throw e;sourceError=e.code}const run=await store.enqueue(row.userid,config,'schedule:'+new Date(row.nextat).toISOString(),'schedule',db);if(sourceError){await db.query("UPDATE workflow_runs SET status='failed',failurecode=$2,finishedat=now() WHERE id=$1",[run.id,sourceError]);await store.notification(db,row.userid,'workflow:'+run.id,'failure','Scheduled workflow sources need attention','automation',run.id,{code:sourceError})}await db.query('UPDATE automation_settings SET nextat=$2,updatedat=now() WHERE userid=$1',[row.userid,nextSchedule(config,now())]);started=sourceError?0:1});if(started)wake();return {started}
 }
 async function schedule(){if(stopped||!await store.available())return;try{await tick();await store.reminders();await store.collect()}catch(e){if(e.code!=='WORKFLOW_BUSY')logger.warn(JSON.stringify({event:'scheduler',status:'deferred'}))}
  const next=(await store.q('SELECT min(nextat) nextat FROM automation_settings WHERE enabled')).rows[0]?.nextat;clearTimeout(scheduleTimer);if(!stopped){scheduleTimer=setTimeout(scheduleWake,Math.min(300000,Math.max(60000,next?new Date(next)-now():300000)));scheduleTimer.unref?.()}
 }
 function scheduleWake(){if(!recurringEnabled||stopped||scheduling)return;scheduling=schedule().catch(()=>logger.warn(JSON.stringify({event:'scheduler',status:'unavailable'}))).finally(()=>{scheduling=null})}
 return {
  start(){wake();scheduleWake()},wake,
  async preferences(owner,body){if(!recurringEnabled&&body?.enabled)throw new HttpError(503,'RECURRING_DISABLED','Recurring schedules are disabled for this release');await ready();if(body===undefined)return await store.settings(owner)??{config:defaultAutomation(),enabled:false,consentat:null,nextat:null,revision:0};if(!body||Object.keys(body).some(k=>!['config','enabled','confirmRecurring'].includes(k))||typeof body.enabled!=='boolean'||body.enabled&&body.confirmRecurring!==true)throw new HttpError(400,'SCHEDULE_CONSENT_REQUIRED','Explicitly confirm recurring execution before enabling a schedule');const config=automationConfig(body.config);await store.sources(owner,config);if(body.enabled&&!(await matcher.context(owner)).resume.trim())throw new HttpError(400,'RESUME_REQUIRED','Upload and confirm a resume first');const r=await store.saveSettings(owner,config,body.enabled,body.enabled?nextSchedule(config,now()):null);scheduleWake();return r},
  async create(owner,body){await ready();if(!body||Object.keys(body).some(k=>!['requestKey'].includes(k))||typeof body.requestKey!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(body.requestKey))throw new HttpError(400,'INVALID_WORKFLOW','Provide a bounded idempotency key');const config=automationConfig((await store.settings(owner))?.config??{});await store.sources(owner,config);if(!(await matcher.context(owner)).resume.trim())throw new HttpError(400,'RESUME_REQUIRED','Upload a readable resume first');const r=await store.enqueue(owner,config,'manual:'+body.requestKey);wake();return {id:r.id,status:r.status}},
  async run(owner,id){await ready();return store.run(owner,id)},
  async cancel(owner,id){await ready();const r=await store.cancel(owner,id);await childCancel(r);wake();return store.run(owner,id)},
  async tracker(owner,id){await ready();return id?store.tracker(owner,id):store.trackers(owner)},
  async addTracker(owner,body){await ready();if(!body||Object.keys(body).some(k=>!['jobId','packageId'].includes(k))||typeof body.jobId!=='string'||body.jobId.length>100||body.packageId!==undefined&&(typeof body.packageId!=='string'||body.packageId.length>100))throw new HttpError(400,'INVALID_TRACKER','Select an owned job and optional application package');return store.addTracker(owner,body.jobId,body.packageId)},
  async editTracker(owner,id,body){await ready();const b=trackerPatch(body);if(b.status==='ready'){const current=await store.tracker(owner,id),packageId=b.packageId===undefined?current.packageid:b.packageId;if(packageId&&(await preparation.package(owner,packageId)).stale)throw new HttpError(409,'STALE_PACKAGE','Regenerate from current evidence before marking ready')}const t=await store.editTracker(owner,id,b);scheduleWake();return t},
  async notifications(owner,id){await ready();return id?store.readNotification(owner,id):store.notifications(owner)},
  async dashboard(owner){await ready();await store.collect(owner);await store.reminders(owner);const [run,entries,packages,notifications]=await Promise.all([store.run(owner),store.trackers(owner),preparation.packages(owner),store.notifications(owner)]);return {run,tracker:entries,packages,notifications,counters:{...(run?.counters??{}),awaitingReview:packages.filter(p=>p.reviewstatus==='draft').length,upcomingInterviews:entries.filter(t=>t.interviewat&&new Date(t.interviewat)>=now()).length,followups:entries.filter(t=>t.followupat&&new Date(t.followupat)<=new Date(+now()+86400000)).length},sources:await hunts.list(owner)}},
  async reviewPackage(owner,id){await ready();const p=await preparation.package(owner,id);if(p.stale)throw new HttpError(409,'STALE_PACKAGE','Regenerate from current candidate/job evidence');if(p.eligibility==='confirmed_conflict')throw new HttpError(409,'ELIGIBILITY_CONFLICT','Resolve the eligibility conflict before approving');await preparation.edit(owner,id,{revision:p.revision,reviewStatus:'reviewed'});const t=await store.addTracker(owner,p.jobid,id);return store.editTracker(owner,t.id,{revision:t.revision,packageId:id,status:['discovered','shortlisted','preparing','ready'].includes(t.status)?'ready':t.status})},
  async triggerToken(owner){await ready();const id=randomUUID(),secret=randomBytes(32).toString('hex');await store.q('UPDATE automation_settings SET triggerid=$2,triggerhash=$3 WHERE userid=$1',[owner,id,hash(secret)]);if(!(await store.settings(owner))?.triggerid)throw new HttpError(400,'SETTINGS_REQUIRED','Save automation preferences first');return {token:id+'.'+secret,note:'Store privately; rotating invalidates the previous token. Only due, explicitly enabled schedules can execute.'}},
  async externalTick(token){await ready();if(typeof token!=='string'||!/^[-a-f0-9]{36}\.[a-f0-9]{64}$/.test(token))throw new HttpError(401,'TRIGGER_DENIED','Invalid workflow trigger');const [id,secret]=token.split('.'),r=(await store.q('SELECT userid,triggerhash FROM automation_settings WHERE triggerid=$1',[id])).rows[0];if(!r?.triggerhash||!timingSafeEqual(Buffer.from(hash(secret)),Buffer.from(r.triggerhash)))throw new HttpError(401,'TRIGGER_DENIED','Invalid workflow trigger');return tick(r.userid)},
  tick,
  async drain(){await running;await scheduling},
  async close(){stopped=true;clearTimeout(timer);clearTimeout(scheduleTimer);await running;await scheduling}
 }
}
