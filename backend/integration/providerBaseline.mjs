// Read-only, loopback-only data preservation evidence. Never prints connection details.
import fs from 'node:fs'
import dotenv from 'dotenv'
import pg from 'pg'
const env = dotenv.parse(fs.readFileSync(new URL('../.env', import.meta.url)))
let url
try {url = new URL(env.DATABASE_URL)} catch {throw new Error('Invalid local database configuration')}
if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw new Error('Remote database refused')
const pool = new pg.Pool({connectionString:env.DATABASE_URL,connectionTimeoutMillis:2500})
try {
  await pool.query('BEGIN READ ONLY')
  for (const table of ['jobs','resumes','candidate_profiles']) {
    const {rows}=await pool.query(`SELECT userid AS owner,count(*)::int AS count,
      md5(string_agg(row_to_json(t)::text,'|' ORDER BY row_to_json(t)::text)) AS fingerprint
      FROM ${table} t GROUP BY userid ORDER BY userid NULLS FIRST`)
    console.log(JSON.stringify({table,rows}))
  }
  console.log(JSON.stringify({table:'job_document_chunks',rows:(await pool.query(`SELECT j.userid AS owner,count(*)::int AS count,
    md5(string_agg(row_to_json(c)::text,'|' ORDER BY c.id)) AS fingerprint
    FROM job_document_chunks c JOIN jobs j ON j.id=c.jobid GROUP BY j.userid ORDER BY j.userid`)).rows}))
  console.log(JSON.stringify({documents:(await pool.query('SELECT count(documenthash)::int AS count FROM jobs')).rows}))
  for(const table of ['jobs','resumes'])console.log(JSON.stringify({table,embeddingBytes:(await pool.query(`SELECT userid AS owner,
    count(embedding)::int AS count, encode(sha256(convert_to(coalesce(string_agg(encode(vector_send(embedding),'hex'),'|' ORDER BY id),''),'UTF8')),'hex') AS fingerprint
    FROM ${table} GROUP BY userid ORDER BY userid NULLS FIRST`)).rows}))
  console.log(JSON.stringify({chunkEmbeddingBytes:(await pool.query(`SELECT j.userid AS owner,count(*)::int AS count,
    encode(sha256(convert_to(coalesce(string_agg(encode(vector_send(c.embedding),'hex'),'|' ORDER BY c.id),''),'UTF8')),'hex') AS fingerprint
    FROM job_document_chunks c JOIN jobs j ON j.id=c.jobid GROUP BY j.userid ORDER BY j.userid`)).rows}))
  await pool.query('ROLLBACK')
} catch(error) { console.log(JSON.stringify({status:'LOCAL_DATABASE_UNAVAILABLE_OR_SCHEMA_INCOMPATIBLE',code:/^[A-Z0-9_]{1,30}$/.test(error.code||'')?error.code:'UNAVAILABLE'}));process.exitCode=1 }
finally {await pool.end()}
