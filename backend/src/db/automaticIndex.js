import {visibleJob,applicationLink,hostedLink,workplace} from './jobVisibility.js'
import { ready, sourceFingerprint } from './rag.js'
export function createAutomaticIndexStore(pool, config) {
  async function query(text,values) {
    const client=await pool.connect();let broken=false
    try {
      await client.query('BEGIN')
      await client.query("SET LOCAL statement_timeout='8s'")
      await client.query("SET LOCAL lock_timeout='1s'")
      const result=await client.query(text,values)
      await client.query('COMMIT');return result
    } catch(error) {
      try{await client.query('ROLLBACK')}catch{broken=true}
      throw error
    } finally{client.release(broken)}
  }
  const eligible = `NOT ${ready} AND (a.jobid IS NULL OR a.fingerprint<>${sourceFingerprint}
    OR a.processingversion<>$2 OR (NOT a.failed AND a.nextattemptat<=now()))`
  const join = 'FROM public.jobs j LEFT JOIN public.rag_index_attempts a ON a.jobid=j.id'
  return {
    async retryDelay() {
      // Sleep until real durable work is due; no periodic empty-database scans.
      const {rows}=await query(`SELECT CASE WHEN min(a.nextattemptat) IS NULL THEN NULL ELSE greatest(0,extract(epoch FROM (min(a.nextattemptat)-now()))*1000)::float8 END AS delay
        ${join} WHERE $1::text='' AND (${visibleJob}) AND j.userid IS NOT NULL AND NOT ${ready}
        AND NOT a.failed AND a.fingerprint=${sourceFingerprint} AND a.processingversion=$2`,['',config.processingVersion,config.model])
      return rows[0]?.delay ?? null
    },
    async next(afterOwner = '') {
      // Keyset owner rotation: one document per owner turn, no owner list in memory.
      const {rows} = await query(`WITH owners AS (
        SELECT DISTINCT j.userid ${join} WHERE (${visibleJob}) AND j.userid IS NOT NULL AND ${eligible}
      ) SELECT userid FROM owners ORDER BY (userid>$1) DESC,userid LIMIT 1`, [afterOwner,config.processingVersion,config.model])
      return rows[0]?.userid || null
    },
    async candidates(db, owner) {
      const {rows} = await query(`SELECT j.id ${join} WHERE j.userid=$1 AND (${visibleJob}) AND ${eligible}
        ORDER BY j.createdat,j.id LIMIT 1`, [owner,config.processingVersion,config.model])
      return rows.map(row=>row.id)
    },
    async record(owner, {id,snapshot,published,error}) {
      if(published) { await query('DELETE FROM public.rag_index_attempts a USING public.jobs j WHERE a.jobid=j.id AND j.id=$1 AND j.userid=$2',[id,owner]);return }
      if(!error || !snapshot)return // Source changes remain pending; publication rechecks freshness.
      const permanent=['INVALID_DOCUMENT','INVALID_CHUNKS','DOCUMENT_TOO_LARGE'].includes(error.code)
      // Infrastructure errors cool down without consuming document retry budget.
      const infrastructure=['RAG_MODEL_UNAVAILABLE','RAG_BUSY'].includes(error.code) || !error.code
      await query(`INSERT INTO public.rag_index_attempts(jobid,fingerprint,processingversion,attempts,nextattemptat,failed,code)
        SELECT j.id,${sourceFingerprint},$2,$3,now()+interval '60 seconds',$4,$5 FROM public.jobs j WHERE j.id=$1 AND j.userid=$6 AND ${sourceFingerprint}=$7
        ON CONFLICT(jobid) DO UPDATE SET
          attempts=CASE WHEN rag_index_attempts.fingerprint<>excluded.fingerprint OR rag_index_attempts.processingversion<>excluded.processingversion THEN excluded.attempts ELSE least(6,rag_index_attempts.attempts+excluded.attempts) END,
          fingerprint=excluded.fingerprint,processingversion=excluded.processingversion,
          nextattemptat=now()+make_interval(secs=>CASE WHEN rag_index_attempts.fingerprint<>excluded.fingerprint OR rag_index_attempts.processingversion<>excluded.processingversion THEN 60 ELSE least(1800,60*power(2,rag_index_attempts.attempts)::int) END),
          failed=CASE WHEN rag_index_attempts.fingerprint<>excluded.fingerprint OR rag_index_attempts.processingversion<>excluded.processingversion THEN excluded.failed ELSE excluded.failed OR (NOT $8 AND rag_index_attempts.attempts>=5) END,code=excluded.code,updatedat=now()`,
        [id,config.processingVersion,infrastructure?0:1,permanent,error.code==='RAG_MODEL_UNAVAILABLE'?'MODEL_UNAVAILABLE':infrastructure?'TEMPORARILY_UNAVAILABLE':'DOCUMENT_FAILED',owner,snapshot,infrastructure])
    },
    async failures(owner) {
      const {rows}=await query(`SELECT count(*) FILTER(WHERE a.failed)::int AS failed,
        count(*) FILTER(WHERE NOT a.failed AND a.nextattemptat>now())::int AS cooling
        ${join} WHERE j.userid=$1 AND (${visibleJob}) AND NOT ${ready}
        AND a.fingerprint=${sourceFingerprint} AND a.processingversion=$2`,[owner,config.processingVersion,config.model])
      return rows[0]
    }
  }
}
