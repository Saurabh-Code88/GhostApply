import {readdir,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

// Read-only check; deployment migration execution is always a separate command.
export async function assertProductionSchema(pool){
  const root=new URL('../../prisma/migrations/',import.meta.url)
  try{
    const expected=(await readdir(root)).filter(n=>/^\d/.test(n)).sort()
    const {rows}=await pool.query({text:'SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations',query_timeout:5000})
    for(const name of expected){
      const text=await readFile(new URL(name+'/migration.sql',root),'utf8'),lf=text.replace(/\r\n/g,'\n')
      // Match Prisma's cross-platform line-ending tolerance without tolerating SQL changes.
      const checksums=[text,lf,lf.replace(/\n/g,'\r\n')].map(s=>createHash('sha256').update(s).digest('hex'))
      if(!rows.some(r=>r.migration_name===name&&checksums.includes(r.checksum)&&r.finished_at&&!r.rolled_back_at))throw Error('pending')
    }
    if(rows.some(r=>!r.finished_at&&!r.rolled_back_at)||rows.some(r=>!expected.includes(r.migration_name)))throw Error('unexpected')
    const {rows:[schema]}=await pool.query({text:`SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS vector,
      to_regclass('public.job_document_chunks') IS NOT NULL AND to_regclass('public.rag_index_attempts') IS NOT NULL AND to_regclass('public.candidate_profiles') IS NOT NULL
      AND to_regclass('public.company_sources') IS NOT NULL AND to_regclass('public.hunt_runs') IS NOT NULL AND to_regclass('public.source_fetch_runs') IS NOT NULL AND to_regclass('public.hunt_observations') IS NOT NULL AS tables`,query_timeout:5000})
    if(!schema?.vector||!schema?.tables)throw Error('schema')
  }catch(error){
    if(['ECONNREFUSED','ETIMEDOUT','ENOTFOUND','57P01','08006'].includes(error.code))throw error
    throw Object.assign(new Error('Database migration history or required schema is not ready; review migrations separately'),{code:'MIGRATIONS_NOT_READY'})
  }
}
export function startupDiagnostic(error){
  if(error.code==='EADDRINUSE')return 'PORT_IN_USE: the configured listening port is already occupied'
  if(error.code==='CONFIGURATION_INVALID')return 'CONFIGURATION_INVALID: review required environment configuration; no values are logged'
  if(error.code==='MIGRATIONS_NOT_READY')return 'MIGRATIONS_NOT_READY: review migration checksums and pgvector schema; startup applies no migrations'
  if(['ECONNREFUSED','ETIMEDOUT','ENOTFOUND','28P01','28000','3D000','P1000','P1001','57P01','08006'].includes(error.code)||error.message==='Database unavailable after bounded connection retries')return 'DATABASE_UNAVAILABLE: check connectivity, TLS, database identity and access permissions'
  return 'STARTUP_FAILED: review database availability and server configuration using private operator diagnostics'
}
