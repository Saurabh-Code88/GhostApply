import {visibleJob,applicationLink,hostedLink,workplace} from './jobVisibility.js'
import { requireUserId } from '../utils/tenant.js'
import { HttpError } from '../utils/httpError.js'
import { ready, validChunk } from './rag.js'
import { validateUnitVector } from '../services/ragEmbeddings.js'
// Identical punctuation folding for FTS documents and queryIntent. No schema change required.
const technical = expression => `replace(replace(replace(replace(lower(${expression}),'c++','cpp'),'c#','csharp'),'node.js','nodejs'),'react.js','reactjs')`
export function createHybridStore(pool,config) {
  async function read(text,values) {
    const client=await pool.connect()
    try{
      await client.query('BEGIN READ ONLY');await client.query("SET LOCAL statement_timeout='8s'");await client.query("SET LOCAL lock_timeout='1s'")
      const result=await client.query({text,values});await client.query('COMMIT');return result.rows
    }catch(error){await client.query('ROLLBACK').catch(()=>{});if(error instanceof HttpError)throw error;throw new HttpError(503,'RAG_STORAGE_UNAVAILABLE','Knowledge base query is unavailable')}
    finally{client.release()}
  }
  const args=owner=>[requireUserId(owner),config.processingVersion,config.model]
  return {
    async companies(owner){return read(`SELECT DISTINCT j.company AS name FROM public.jobs j WHERE j.userid=$1 AND (${visibleJob}) ORDER BY j.company LIMIT 100`,[requireUserId(owner)])},
    async eligibleJobs(owner,strict){
      const values=args(owner),where=[]
      for(const [key,column] of Object.entries({company:'company',location:'location',roleCategory:'rolecategory',provider:'source',companySourceId:'companysourceid'}))if(strict[key]){values.push(strict[key]);where.push(`j.${column}=$${values.length}`)}
      if(strict.workplaceType){values.push(strict.workplaceType);where.push(`${workplace}=$${values.length}`)}
      if(strict.roleCategories){values.push(strict.roleCategories);where.push(`j.rolecategory=ANY($${values.length}::text[])`)}
      if(strict.employmentType&&strict.employmentType!=='internship'){values.push(strict.employmentType);where.push(`j.employmenttype=$${values.length}`)}
      if(strict.fetchedWithinDays!==undefined){values.push(strict.fetchedWithinDays);where.push(`j.lastfetchedat>=timezone('UTC',now())-($${values.length}::int * interval '1 day')`)}
      const rows=await read(`SELECT j.id AS "jobId",j.title,j.company,j.description,j.location,${applicationLink} AS "applicationUrl",${hostedLink} AS "hostedUrl",j.source AS provider,j.providerregion AS region,j.companysourceid AS "companySourceId",${workplace} AS "workplaceType",j.providermetadata AS "providerMetadata",j.ragindexedhash AS "documentHash",
        j.experiencelevel AS "experienceLevel",j.rolecategory AS "roleCategory",j.employmenttype AS "employmentType",j.locationeligibility AS "locationEligibility"
        FROM public.jobs j WHERE j.userid=$1 AND (${visibleJob}) AND ${ready} ${where.length?'AND '+where.join(' AND '):''} ORDER BY j.id LIMIT 1001`,values)
      if(rows.length>1000)throw new HttpError(422,'RAG_SCOPE_TOO_BROAD','Narrow company, role, location or freshness filters to at most 1000 current jobs')
      return rows
    },
    async candidates(owner,jobs,{vector,keywordQuery,poolLimit=60}){
      if(!jobs.length)return {vector:[],keyword:[]}
      const values=[...args(owner),JSON.stringify(jobs.map(j=>({id:j.jobId,hash:j.documentHash})))],limit=Math.min(60,Math.max(1,poolLimit))
      const base=`WITH eligible AS MATERIALIZED (SELECT j.* FROM public.jobs j JOIN jsonb_to_recordset($4::jsonb) e(id text,hash text) ON e.id=j.id AND e.hash=j.ragindexedhash
        WHERE j.userid=$1 AND (${visibleJob}) AND ${ready})`
      const fields=`c.id AS "chunkId",c.jobid AS "jobId",c.chunkindex AS "chunkIndex",c.sectionlabel AS "sectionLabel",c.content AS text,c.documenthash AS "documentHash",c.processingversion AS "processingVersion"`
      const result={vector:[],keyword:[]}
      if(vector){
        const distance='c.embedding <=> $5::vector'
        result.vector=await read(`${base}, ranked AS (SELECT ${fields},1-(${distance}) AS similarity,
          row_number() OVER(PARTITION BY c.jobid ORDER BY ${distance},c.id) AS position
          FROM public.job_document_chunks c JOIN eligible j ON j.id=c.jobid WHERE ${validChunk})
          SELECT * FROM ranked WHERE position<=2 ORDER BY similarity DESC,"chunkId" LIMIT $6`,[...values,JSON.stringify(validateUnitVector(vector)),limit])
      }
      if(keywordQuery){
        const document=`setweight(to_tsvector('english',${technical('j.title')}),'A') || setweight(to_tsvector('english',${technical('c.content')}),'B')`,query=`websearch_to_tsquery('english',$5)`
        result.keyword=await read(`${base}, passages AS MATERIALIZED (SELECT ${fields},(${document}) AS terms
          FROM public.job_document_chunks c JOIN eligible j ON j.id=c.jobid WHERE ${validChunk}),
          scored AS (SELECT *,ts_rank_cd(terms,${query}) AS "keywordScore" FROM passages WHERE terms @@ ${query}),
          ranked AS (SELECT *,row_number() OVER(PARTITION BY "jobId" ORDER BY "keywordScore" DESC,"chunkId") AS position FROM scored)
          SELECT "chunkId","jobId","chunkIndex","sectionLabel",text,"documentHash","processingVersion","keywordScore",position
          FROM ranked WHERE position<=2 ORDER BY "keywordScore" DESC,"chunkId" LIMIT $6`,[...values,keywordQuery,limit])
      }
      return result
    },
    async passages(owner,jobs){
      if(!jobs.length)return []
      if(jobs.length>10)throw new HttpError(400,'INVALID_CITATIONS','Too many documents')
      return read(`SELECT c.id AS "chunkId",j.id AS "jobId",c.chunkindex AS "chunkIndex",c.content AS text,c.sectionlabel AS "sectionLabel",c.documenthash AS "documentHash",c.processingversion AS "processingVersion"
        FROM public.job_document_chunks c JOIN public.jobs j ON j.id=c.jobid JOIN jsonb_to_recordset($4::jsonb) r(id text,hash text) ON r.id=j.id AND r.hash=j.ragindexedhash
        WHERE j.userid=$1 AND (${visibleJob}) AND ${ready} AND ${validChunk} AND c.chunkindex<128 ORDER BY j.id,c.chunkindex LIMIT 1280`,[...args(owner),JSON.stringify(jobs.map(j=>({id:j.jobId,hash:j.documentHash})))])
    },
    async verify(owner,references){
      if(!references.length)return []
      if(references.length>120)throw new HttpError(400,'INVALID_CITATIONS','Too many source references')
      return read(`SELECT c.id AS "chunkId",j.id AS "jobId",j.ragindexedhash AS "documentHash",${applicationLink} AS "applicationUrl",${hostedLink} AS "hostedUrl",j.source AS provider,j.providerregion AS region,j.companysourceid AS "companySourceId",${workplace} AS "workplaceType",j.providermetadata AS "providerMetadata",c.processingversion AS "processingVersion"
        FROM public.job_document_chunks c JOIN public.jobs j ON j.id=c.jobid JOIN jsonb_to_recordset($4::jsonb) r("chunkId" text,"jobId" text,"documentHash" text)
        ON r."chunkId"=c.id AND r."jobId"=j.id AND r."documentHash"=j.ragindexedhash
        WHERE j.userid=$1 AND (${visibleJob}) AND ${ready} AND ${validChunk}`,[...args(owner),JSON.stringify(references)])
    },
    async resume(owner){return (await read('SELECT id,content,updatedat AS "updatedAt" FROM public.resumes WHERE userid=$1',[requireUserId(owner)]))[0]||null},
    async resumeCurrent(owner,id,updatedAt){return (await read('SELECT id FROM public.resumes WHERE userid=$1 AND id=$2 AND updatedat=$3',[requireUserId(owner),id,updatedAt])).length===1}
  }
}
