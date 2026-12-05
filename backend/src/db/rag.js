import {visibleJob,applicationLink,hostedLink,workplace} from './jobVisibility.js'
import { createHash } from 'node:crypto'
import { requireUserId } from '../utils/tenant.js'
import { HttpError } from '../utils/httpError.js'
import { validateUnitVector } from '../services/ragEmbeddings.js'

// Hash current source fields in PostgreSQL, including the supplied provider document hash.
// This also catches a manual text edit that forgot to update documenthash/embeddingstale.
export const sourceFingerprint = `encode(sha256(convert_to(jsonb_build_array(j.id,j.userid,j.title,j.company,j.description,j.location,
  j.department,j.employmenttype,j.rolecategory,j.experiencelevel,j.locationeligibility,j.documenthash)::text,'UTF8')),'hex')`
export const validChunk = `c.documenthash=j.ragindexedhash AND c.processingversion=$2 AND c.embeddingmodel=$3
  AND c.chunkindex>=0 AND c.chunkindex<j.ragchunkcount AND c.contenthash=encode(sha256(convert_to(c.content,'UTF8')),'hex')`
const manifest = `j.ragindexedhash=${sourceFingerprint} AND j.ragindexedversion=$2 AND j.ragchunkcount>0
  AND (SELECT count(*) FROM public.job_document_chunks c WHERE c.jobid=j.id) = j.ragchunkcount
  AND (SELECT count(*) FROM public.job_document_chunks c WHERE c.jobid=j.id AND ${validChunk}) = j.ragchunkcount`
export const ready = `coalesce((${manifest} AND NOT j.embeddingstale),false)`
const args = (owner, config) => [requireUserId(owner), config.processingVersion, config.model]
function scoped(db, owner, config) {
  const values = args(owner, config)
  return {
    async assertOwner() {
      const result = await db.query('SELECT id FROM public.users WHERE id=$1', [owner])
      if (result.rowCount !== 1) throw new HttpError(404, 'USER_NOT_FOUND', 'User does not exist')
    },
    async status() {
      const { rows } = await db.query(`SELECT count(*)::int AS available,
        count(*) FILTER (WHERE ${ready})::int AS indexed,
        count(*) FILTER (WHERE j.ragindexedhash IS NOT NULL AND NOT ${ready})::int AS stale,
        coalesce(sum(CASE WHEN ${ready} THEN j.ragchunkcount ELSE 0 END),0)::int AS chunks
        FROM public.jobs j WHERE j.userid=$1 AND (${visibleJob})`, values)
      const row = rows[0]
      return { availableDocuments: row.available, indexedDocuments: row.indexed, pendingDocuments: row.available-row.indexed,
        staleDocuments: row.stale, failedDocuments: null, failuresTracked: false, validChunks: row.chunks,
        activeEmbeddingModel: config.model, embeddingDimension: config.dimension, processingVersion: config.processingVersion,
        ready: row.available > 0 && row.available === row.indexed, statusLoadsModel: false, indexingReadiness: { storage: 'ready', model: 'not_checked', requiresExplicitCommand: true } }
    },
    async candidates(limit, force) {
      const { rows } = await db.query(`SELECT j.id FROM public.jobs j WHERE j.userid=$1 AND (${visibleJob})
        AND ($4::boolean OR NOT ${ready}) ORDER BY j.createdat,j.id LIMIT $5`, [...values, force, limit])
      return rows.map(row => row.id)
    },
    async load(jobId) {
      const { rows } = await db.query(`SELECT j.id,j.title,j.company,j.description,${sourceFingerprint} AS snapshot,
        ${ready} AS ready FROM public.jobs j WHERE j.userid=$1 AND (${visibleJob}) AND j.id=$4`, [...values, jobId])
      if (!rows[0]) return null
      return rows[0]
    },
    async reusable(jobId) {
      const { rows } = await db.query(`SELECT c.contenthash,c.content,c.embedding::text AS vector FROM public.job_document_chunks c
        JOIN public.jobs j ON j.id=c.jobid WHERE j.userid=$1 AND (${visibleJob}) AND c.jobid=$4
        AND c.processingversion=$2 AND c.embeddingmodel=$3`, [...values, jobId])
      return rows
    },
    async publish(jobId, snapshot, chunks) {
      if (!chunks.length || chunks.length > 5000) throw new HttpError(422, 'INVALID_CHUNKS', 'Chunk set is empty or too large')
      const hashes = new Set()
      for (const [index, chunk] of chunks.entries()) {
        if (chunk.chunkIndex !== index || hashes.has(chunk.contentHash) || createHash('sha256').update(chunk.content).digest('hex') !== chunk.contentHash || chunk.tokenCount > config.chunkTokens) throw new HttpError(422, 'INVALID_CHUNKS', 'Chunk manifest is invalid')
        hashes.add(chunk.contentHash); validateUnitVector(chunk.embedding)
      }
      // The expensive model work has already finished. Only this short publish uses a transaction.
      await db.query('BEGIN')
      try {
        await db.query("SET LOCAL lock_timeout='3s'")
        await db.query("SET LOCAL statement_timeout='30s'")
        const { rows } = await db.query(`SELECT ${sourceFingerprint} AS snapshot FROM public.jobs j
          WHERE j.id=$1 AND j.userid=$2 AND (${visibleJob}) FOR UPDATE`, [jobId, owner])
        if (rows[0]?.snapshot !== snapshot) { await db.query('ROLLBACK'); return false }
        await db.query(`DELETE FROM public.job_document_chunks c USING public.jobs j WHERE c.jobid=j.id AND j.id=$1 AND j.userid=$2 AND (${visibleJob})`, [jobId, owner])
        for (let start = 0; start < chunks.length; start += 100) {
          const batch = chunks.slice(start,start+100).map(chunk => ({ ...chunk,
            id: createHash('sha256').update(JSON.stringify([jobId,snapshot,config.processingVersion,chunk.chunkIndex,chunk.contentHash])).digest('hex'),
            vector: JSON.stringify(chunk.embedding) }))
          await db.query(`INSERT INTO public.job_document_chunks(id,jobid,chunkindex,sectionlabel,content,contenthash,documenthash,embeddingmodel,processingversion,tokencount,embedding)
            SELECT b.id,j.id,b."chunkIndex",b."sectionLabel",b.content,b."contentHash",$3,$4,$5,b."tokenCount",b.vector::vector
            FROM jsonb_to_recordset($6::jsonb) AS b(id text,"chunkIndex" int,"sectionLabel" text,content text,"contentHash" text,"tokenCount" int,vector text)
            CROSS JOIN public.jobs j WHERE j.id=$1 AND j.userid=$2 AND (${visibleJob})`,
          [jobId, owner, snapshot, config.model, config.processingVersion, JSON.stringify(batch)])
        }
        const result = await db.query(`UPDATE public.jobs j SET ragindexedhash=$3,ragindexedversion=$4,ragchunkcount=$5,ragindexedat=timezone('UTC',now()),embeddingstale=false
          WHERE j.id=$1 AND j.userid=$2 AND (${visibleJob}) AND ${sourceFingerprint}=$3`, [jobId,owner,snapshot,config.processingVersion,chunks.length])
        if (result.rowCount !== 1) throw new Error('Source changed while publishing')
        await db.query('COMMIT'); return true
      } catch (error) { await db.query('ROLLBACK'); throw error }
    },
    async search(vector, topK, filters) {
      const queryArgs = [...values, JSON.stringify(validateUnitVector(vector)), topK], clauses = []
      const columns = { company: 'company', location: 'location', roleCategory: 'rolecategory', experienceLevel: 'experiencelevel', employmentType: 'employmenttype', locationEligibility: 'locationeligibility',provider:'source',companySourceId:'companysourceid' }
      for (const [name, value] of Object.entries(filters)) { queryArgs.push(value); clauses.push(`${name==='workplaceType'?workplace:'j.'+columns[name]}=$${queryArgs.length}`) }
      const { rows } = await db.query(`SELECT c.id AS "chunkId",c.jobid AS "jobId",c.chunkindex AS "chunkIndex",c.sectionlabel AS "sectionLabel",
        c.content AS text,c.contenthash AS "contentHash",c.documenthash AS "documentHash",c.embeddingmodel AS "embeddingModel",
        c.processingversion AS "processingVersion",j.title,j.company,j.location,${applicationLink} AS "applicationUrl",${hostedLink} AS "hostedUrl",j.source AS provider,j.providerregion AS region,j.companysourceid AS "companySourceId",${workplace} AS "workplaceType",j.providermetadata AS "providerMetadata",
        1-(c.embedding <=> $4::vector) AS similarity
        FROM public.job_document_chunks c JOIN public.jobs j ON j.id=c.jobid
        WHERE j.userid=$1 AND (${visibleJob}) AND ${ready} AND ${validChunk}
        ${clauses.length ? 'AND '+clauses.join(' AND ') : ''}
        ORDER BY c.embedding <=> $4::vector,c.id LIMIT $5`, queryArgs)
      return rows
    }
  }
}
export function createRagStore(pool, config) {
  const read = (owner, method, ...values) => scoped(pool, owner, config)[method](...values)
  return {
    async status(owner) { await read(owner,'assertOwner'); return read(owner,'status') },
    async search(owner, ...values) { await read(owner,'assertOwner'); return read(owner,'search',...values) },
    async preview(owner, limit, force) { await read(owner,'assertOwner'); return { status: await read(owner,'status'), ids: await read(owner,'candidates',limit,force) } },
    async withOwner(owner, work) {
      requireUserId(owner)
      const client = await pool.connect(); let locked=false, broken=false
      try {
        locked = (await client.query('SELECT pg_try_advisory_lock(hashtext($1),hashtext($2)) AS locked',['rag-index',owner])).rows[0]?.locked===true
        if (!locked) throw new HttpError(409, 'RAG_INDEX_IN_PROGRESS', 'An indexing run is already active for this owner')
        await client.query("SET statement_timeout='30s'")
        const session = scoped(client,owner,config); await session.assertOwner()
        return await work(session)
      } finally {
        // Roll back any failed publish before releasing its session-level advisory lock.
        try { await client.query('ROLLBACK'); if(locked) await client.query('SELECT pg_advisory_unlock(hashtext($1),hashtext($2))',['rag-index',owner]); await client.query('RESET statement_timeout') } catch { broken=true }
        client.release(broken)
      }
    }
  }
}
