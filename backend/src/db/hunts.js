import {randomUUID,createHash} from 'node:crypto'
import {HttpError} from '../utils/httpError.js'
import {requireUserId} from '../utils/tenant.js'
import {absenceTransition,qualifyingAbsence} from '../services/vacancyLifecycle.js'
const missing=()=>new HttpError(404,'NOT_FOUND','Resource not found')
export function createHuntStore(pool){
 const tx=async work=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='3s'");const r=await work(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}
 const owner=async(c,user)=>{requireUserId(user);if(!(await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user])).rowCount)throw new HttpError(401,'UNAUTHORIZED','Account unavailable')}
 const source=async(c,user,id,lock=false)=>{const r=await c.query('SELECT * FROM company_sources WHERE id=$1 AND userid=$2'+(lock?' FOR UPDATE':''),[id,user]);if(!r.rowCount)throw missing();return r.rows[0]}
 const run=async(c,user,id)=>{const r=await c.query('SELECT * FROM hunt_runs WHERE id=$1 AND userid=$2',[id,user]);if(!r.rowCount)throw missing();return r.rows[0]}
 async function fence(c,lease,fetch){
  const r=await c.query("SELECT * FROM hunt_runs WHERE id=$1 AND leasetoken=$2 AND leaseuntil>now() AND deadlineat>now() AND status='running' AND NOT cancelrequested FOR UPDATE",[lease.id,lease.token])
  if(!r.rowCount)throw new HttpError(409,'LEASE_LOST','Execution is no longer authorized')
  const s=await source(c,r.rows[0].userid,fetch.sourceid,true)
  if(!s.enabled||s.removedat||s.revision!==fetch.revision)throw new HttpError(409,'SOURCE_CHANGED','Source configuration changed')
  return s
 }
 return {
  tx,
  async list(user){requireUserId(user);return (await pool.query('SELECT * FROM company_sources WHERE userid=$1 ORDER BY createdat,id',[user])).rows},
  async add(user,board,label,provenance='user_supplied',idempotent=false){
   try{return await tx(async c=>{await owner(c,user);const existing=(await c.query('SELECT * FROM company_sources WHERE userid=$1 AND canonicalkey=$2',[user,board.key])).rows[0];if(existing){if(idempotent)return existing;throw new HttpError(409,'SOURCE_EXISTS','This board already exists for this account')}
    if((await c.query('SELECT count(*)::int n FROM company_sources WHERE userid=$1',[user])).rows[0].n>=100)throw new HttpError(409,'SOURCE_LIMIT','Source limit reached')
    return (await c.query('INSERT INTO company_sources(id,userid,provider,region,boardtoken,canonicalkey,label,provenance,sourceurl,sourceevidence) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[randomUUID(),user,board.provider,board.region,board.token,board.key,label,provenance,board.sourceUrl??null,board.evidence?JSON.stringify(board.evidence):null])).rows[0]})}catch(e){if(e.code==='23505')throw new HttpError(409,'SOURCE_EXISTS','This board already exists for this account');throw e}
  },
  async patch(user,id,patch){return tx(async c=>{const s=await source(c,user,id,true);return (await c.query('UPDATE company_sources SET label=$1,enabled=$2,removedat=$3,revision=revision+1,updatedat=now() WHERE id=$4 AND userid=$5 RETURNING *',[patch.label===undefined?s.label:patch.label,patch.remove?false:patch.enabled??s.enabled,patch.remove?new Date():patch.restore?null:s.removedat,id,user])).rows[0]})},
  async validation(user,id,status,code){return tx(async c=>{const s=await source(c,user,id,true);return (await c.query('UPDATE company_sources SET validationstatus=$1,validatedat=now(),failurecode=$2 WHERE id=$3 AND userid=$4 RETURNING *',[status,code,id,user])).rows[0]})},
  async getSource(user,id){return source(pool,user,id)},
  async create(user,ids,key){
   const hash=createHash('sha256').update(JSON.stringify(ids?[...ids].sort():null)).digest('hex')
   try{return await tx(async c=>{await owner(c,user);const old=(await c.query('SELECT * FROM hunt_runs WHERE userid=$1 AND requestkey=$2',[user,key])).rows[0];if(old){if(old.selectionhash!==hash)throw new HttpError(409,'IDEMPOTENCY_CONFLICT','Request key was used for another selection');return old}
    if(!(await c.query("SELECT pg_try_advisory_xact_lock(hashtext('hunt-admission'),0) locked")).rows[0].locked)throw new HttpError(409,'HUNT_BUSY','Legacy discovery is active')
    const selected=(await c.query('SELECT * FROM company_sources WHERE userid=$1 AND enabled AND removedat IS NULL AND ($2::text[] IS NULL OR id=ANY($2)) ORDER BY createdat,id FOR UPDATE',[user,ids])).rows
    if(!selected.length||selected.length>8||ids&&selected.length!==ids.length)throw new HttpError(400,'INVALID_SOURCE_SELECTION','Select one to eight enabled owned sources')
    const h=(await c.query('INSERT INTO hunt_runs(id,userid,requestkey,selectionhash) VALUES($1,$2,$3,$4) RETURNING *',[randomUUID(),user,key,hash])).rows[0]
    for(const s of selected)await c.query('INSERT INTO source_fetch_runs(id,huntid,sourceid,userid,revision) VALUES($1,$2,$3,$4,$5)',[randomUUID(),h.id,s.id,user,s.revision])
    return h})}catch(e){if(e.code==='23505')throw new HttpError(409,'HUNT_BUSY','A hunt is already active');throw e}
  },
  async get(user,id){const h=await run(pool,user,id);const fetches=(await pool.query(`SELECT f.*,COALESCE(o.counts,'{}') AS progress FROM source_fetch_runs f LEFT JOIN LATERAL
   (SELECT jsonb_object_agg(outcome,n) counts FROM (SELECT outcome,count(*)::int n FROM hunt_observations WHERE fetchid=f.id AND userid=$2 GROUP BY outcome) x) o ON true WHERE f.huntid=$1 AND f.userid=$2 ORDER BY f.id`,[id,user])).rows;const {leasetoken,...safe}=h;return {...safe,sources:fetches.map(f=>{if(!f.snapshot)return f;const {identities,listedIdentities,...evidence}=f.snapshot;return {...f,snapshot:{...evidence,observedIdentityCount:identities?.length??0}}})}},
  async cancel(user,id){return tx(async c=>{await run(c,user,id);const r=(await c.query("UPDATE hunt_runs SET cancelrequested=true,status=CASE WHEN status='queued' THEN 'cancelled' WHEN status='running' THEN 'cancelling' ELSE status END,finishedat=CASE WHEN status='queued' THEN now() ELSE finishedat END WHERE id=$1 AND userid=$2 RETURNING id,status",[id,user])).rows[0];if(r.status==='cancelled')await c.query("UPDATE source_fetch_runs SET status='cancelled',finishedat=now(),failurecode='CANCELLED' WHERE huntid=$1 AND status IN ('queued','running')",[id]);return r})},
  async active(){return (await pool.query("SELECT id,leaseuntil FROM hunt_runs WHERE status IN ('queued','running','cancelling') ORDER BY createdat LIMIT 1")).rows[0]},
  async claim(id){const token=randomUUID();return tx(async c=>{
   const {rows}=await c.query("UPDATE hunt_runs SET status=CASE WHEN cancelrequested THEN 'cancelled' WHEN deadlineat<=now() THEN 'failed' ELSE 'running' END,leasetoken=$2,leaseuntil=now()+interval '60 seconds',attempts=attempts+1,startedat=COALESCE(startedat,now()),finishedat=CASE WHEN cancelrequested OR deadlineat<=now() THEN now() ELSE NULL END,failurecode=CASE WHEN deadlineat<=now() THEN 'EXECUTION_BUDGET' ELSE NULL END WHERE id=$1 AND status IN ('queued','running','cancelling') AND (leaseuntil IS NULL OR leaseuntil<=now()) RETURNING *",[id,token]);if(!rows.length)return null
   const h=rows[0];if(h.status!=='running'){await c.query("UPDATE source_fetch_runs SET status=$2,finishedat=now() WHERE huntid=$1 AND status IN ('queued','running')",[id,h.status==='cancelled'?'cancelled':'failed']);return null}
   await c.query("UPDATE source_fetch_runs SET status='queued' WHERE huntid=$1 AND status='running'",[id]);return {id,token,owner:h.userid,deadline:h.deadlineat}
  })},
  async heartbeat(lease){return (await pool.query("UPDATE hunt_runs SET leaseuntil=now()+interval '60 seconds' WHERE id=$1 AND leasetoken=$2 AND leaseuntil>now() AND deadlineat>now() AND status='running' AND NOT cancelrequested RETURNING id",[lease.id,lease.token])).rowCount===1},
  async pending(lease){return (await pool.query("SELECT * FROM source_fetch_runs WHERE huntid=$1 AND userid=$2 AND status='queued' ORDER BY id",[lease.id,lease.owner])).rows},
  async begin(lease,fetch){return tx(async c=>{const s=await fence(c,lease,fetch);await c.query("UPDATE source_fetch_runs SET status='running',startedat=now(),attempts=attempts+1 WHERE id=$1 AND userid=$2",[fetch.id,lease.owner]);return s})},
  async save(lease,fetch,job){return tx(async c=>{
   const s=await fence(c,lease,fetch)
   if(job.provider!==s.provider||job.region!==s.region||job.boardToken!==s.boardtoken||job.boardIdentity!==s.canonicalkey)throw new HttpError(400,'PROVIDER_CONTRACT','Vacancy identity is inconsistent')
   if(!await c.query('SELECT pg_try_advisory_xact_lock(hashtext($1),hashtext($2)) locked',['greenhouse-ingestion',lease.owner]).then(r=>r.rows[0].locked))throw new HttpError(409,'FETCH_IN_PROGRESS','Legacy discovery is active')
   const previous=(await c.query('SELECT outcome FROM hunt_observations WHERE fetchid=$1 AND providerjobid=$2 AND userid=$3',[fetch.id,job.providerJobId,lease.owner])).rows[0];if(previous)return previous.outcome
   const persistedUrl=job.url??job.hostedUrl // v3 canonical URL remains unchanged; original hosted evidence is retained separately
   const rows=(await c.query('SELECT * FROM jobs WHERE userid=$1 AND ((source=$2 AND providerregion=$3 AND boardtoken=$4 AND providerjobid=$5) OR ($6::text IS NOT NULL AND url=$6)) FOR UPDATE',[lease.owner,s.provider,s.region,s.boardtoken,job.providerJobId,persistedUrl])).rows
   const matching=rows.find(r=>r.source===s.provider&&r.providerregion===s.region&&r.boardtoken===s.boardtoken&&r.providerjobid===job.providerJobId)
   let old=matching,outcome,id
   if(rows.some(r=>r!==matching&&(!!matching||r.source!==s.provider||r.providerjobid&&r.providerjobid!==job.providerJobId||r.boardtoken&&r.boardtoken!==s.boardtoken||r.providerregion!==s.region)))outcome='url_collision'
   else if(!old&&rows.length&&s.provider==='greenhouse'&&!rows[0].providerjobid)old=rows[0]
   else if(!old&&rows.length)outcome='identity_collision'
   if(old?.companysourceid&&old.companysourceid!==s.id)outcome='identity_collision'
   if(!job.hostedUrl||!job.company)throw new HttpError(422,'MISSING_PERSISTENCE_EVIDENCE','A company label and original hosted URL are required')
   if(!outcome){id=old?.id??randomUUID();outcome=!old?'inserted':old.documenthash===job.documentHash?'duplicate':'updated'
    const values=[job.title,job.company,job.description,job.location,job.department,job.employmentType,job.roleCategory,job.experienceLevel,job.locationEligibility,job.documentHash,persistedUrl,job.postedAt??null,job.providerUpdatedAt??null,job.applicationUrl,JSON.stringify({hostedUrl:job.hostedUrl,employer:job.employer,location:job.locationMetadata,provider:job.providerMetadata,team:job.team}),s.id]
    const columns=['title','company','description','location','department','employmenttype','rolecategory','experiencelevel','locationeligibility','documenthash','url','postedat','providerupdatedat','applicationurl','providermetadata','companysourceid']
    if(old)await c.query(`UPDATE jobs SET ${columns.map((x,i)=>x+'=$'+(i+1)).join(',')},lastfetchedat=now(),lastseenat=now(),firstseenat=COALESCE(firstseenat,createdat),updatedat=now(),availability='open',absencecount=0,firstabsentat=NULL,lastabsentat=NULL,lastabsencefetchid=NULL,embeddingstale=embeddingstale OR documenthash IS DISTINCT FROM $10 WHERE id=$17 AND userid=$18`,[...values,id,lease.owner])
    else await c.query(`INSERT INTO jobs(id,userid,source,providerregion,boardtoken,providerjobid,${columns.join(',')},createdat,updatedat,lastfetchedat,firstseenat,lastseenat,availability,embeddingstale) VALUES($1,$2,$3,$4,$5,$6,${columns.map((_,i)=>'$'+(i+7)).join(',')},now(),now(),now(),now(),now(),'open',true)`,[id,lease.owner,s.provider,s.region,s.boardtoken,job.providerJobId,...values])
   }
   await c.query('INSERT INTO hunt_observations(fetchid,userid,providerjobid,jobid,outcome) VALUES($1,$2,$3,$4,$5)',[fetch.id,lease.owner,job.providerJobId,id??null,outcome]);return outcome
  })},
  async completeSource(lease,fetch,result,authoritative=false){return tx(async c=>{
   const s=await fence(c,lease,fetch),ids=s.provider==='ashby'?result.snapshot.listedIdentities??[]:result.snapshot.identities
   await c.query("UPDATE jobs SET lastseenat=now(),firstseenat=COALESCE(firstseenat,createdat),availability='open',absencecount=0,firstabsentat=NULL,lastabsentat=NULL,lastabsencefetchid=NULL WHERE userid=$1 AND companysourceid=$2 AND providerjobid=ANY($3)",[lease.owner,s.id,ids])
   const collisions=(await c.query("SELECT count(*)::int n FROM hunt_observations WHERE fetchid=$1 AND outcome IN ('url_collision','identity_collision')",[fetch.id])).rows[0].n
   const snap={...result.snapshot,storageFailure:result.snapshot.storageFailure===true||collisions>0,lifecycleAuthoritative:authoritative&&result.snapshot.lifecycleAuthoritative}
   if(qualifyingAbsence(snap,authoritative)){
    const absent=(await c.query('SELECT * FROM jobs WHERE userid=$1 AND companysourceid=$2 AND NOT(providerjobid=ANY($3)) FOR UPDATE',[lease.owner,s.id,ids])).rows
    for(const job of absent){const next=absenceTransition(job,new Date(),fetch.id);if(next)await c.query('UPDATE jobs SET availability=$1,absencecount=$2,firstabsentat=$3,lastabsentat=$4,lastabsencefetchid=$5 WHERE id=$6 AND userid=$7',[next.availability,next.absencecount,next.firstabsentat,next.lastabsentat,next.lastabsencefetchid,job.id,lease.owner])}
   }
   const incomplete=!snap.enumerationComplete||!snap.identityComplete||snap.storageFailure||snap.transportFailure||snap.budgetFailure||snap.truncated
   const status=collisions||result.counts.invalid||incomplete?'failed':'succeeded',code=collisions?'PERSISTENCE_COLLISION':result.counts.invalid?'INVALID_RECORDS':incomplete?'INCOMPLETE_SNAPSHOT':null
   await c.query('UPDATE source_fetch_runs SET status=$1,retrieved=$2,invalid=$3,snapshot=$4,failurecode=$5,finishedat=now() WHERE id=$6 AND userid=$7',[status,result.counts.retrieved,result.counts.invalid,JSON.stringify(snap),code,fetch.id,lease.owner])
   if(status==='succeeded')await c.query("UPDATE company_sources SET lastsuccessat=now(),failurecode=NULL,validationstatus='valid',validatedat=now(),lastnewjobs=(SELECT count(*) FROM hunt_observations WHERE fetchid=$1 AND outcome='inserted') WHERE id=$2 AND userid=$3",[fetch.id,s.id,lease.owner])
   else await c.query("UPDATE company_sources SET failurecode=$1,lastnewjobs=(SELECT count(*) FROM hunt_observations WHERE fetchid=$2 AND outcome='inserted') WHERE id=$3 AND userid=$4",[code,fetch.id,s.id,lease.owner])
   return status
  })},
  async failSource(lease,fetch,code,snapshot=null,counts=null){return tx(async c=>{
   const current=(await c.query("SELECT * FROM hunt_runs WHERE id=$1 AND userid=$2 AND leasetoken=$3 AND leaseuntil>now() AND status IN ('running','cancelling') FOR UPDATE",[lease.id,lease.owner,lease.token])).rows[0];if(!current)return
   if(current.cancelrequested)code='CANCELLED'
   await c.query("UPDATE source_fetch_runs SET status=$1,failurecode=$2,snapshot=$3,retrieved=COALESCE($6,retrieved),invalid=COALESCE($7,invalid),finishedat=now() WHERE id=$4 AND userid=$5",[code==='SOURCE_CHANGED'?'skipped':code==='CANCELLED'?'cancelled':'failed',code,snapshot?JSON.stringify({...snapshot,lifecycleAuthoritative:false,storageFailure:snapshot.storageFailure===true||code==='STORAGE_FAILED'}):null,fetch.id,lease.owner,counts?.retrieved??null,counts?.invalid??null])
   await c.query("UPDATE company_sources SET failurecode=$1,lastnewjobs=(SELECT count(*) FROM hunt_observations WHERE fetchid=$2 AND outcome='inserted') WHERE id=$3 AND userid=$4",[code,fetch.id,fetch.sourceid,lease.owner])
  })},
  async finish(lease){return tx(async c=>{
   const h=(await c.query('SELECT * FROM hunt_runs WHERE id=$1 AND leasetoken=$2 AND leaseuntil>now() FOR UPDATE',[lease.id,lease.token])).rows[0];if(!h||!['running','cancelling'].includes(h.status))return
   const f=(await c.query('SELECT status FROM source_fetch_runs WHERE huntid=$1',[h.id])).rows
   const good=f.filter(x=>x.status==='succeeded').length
   const observed=(await c.query("SELECT count(*)::int n FROM hunt_observations o JOIN source_fetch_runs f ON f.id=o.fetchid WHERE f.huntid=$1 AND o.outcome IN ('inserted','updated','duplicate')",[h.id])).rows[0].n
   const status=h.cancelrequested?'cancelled':good===f.length&&f.length?'succeeded':good||observed?'partial':'failed'
   await c.query("UPDATE source_fetch_runs SET status=$2,finishedat=now(),failurecode=COALESCE(failurecode,$3) WHERE huntid=$1 AND status IN ('queued','running')",[h.id,h.cancelrequested?'cancelled':'failed',h.cancelrequested?'CANCELLED':'EXECUTION_INTERRUPTED'])
   await c.query('UPDATE hunt_runs SET status=$1,finishedat=now(),leaseuntil=NULL,leasetoken=NULL WHERE id=$2 AND leasetoken=$3',[status,h.id,lease.token])
  })}
 }
}
