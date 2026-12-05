// Read-only historical comparison using the exact recorded whole-row algorithm.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
import {createHash} from 'node:crypto'
const settings=dotenv.parse(await readFile(new URL('../.env',import.meta.url),'utf8'))
const url=new URL(settings.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5433');assert.equal(url.pathname,'/ghostapply')
const pool=new pg.Pool({connectionString:url.href,max:1})
try{
 await pool.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
 const historical=JSON.parse(await readFile(new URL('../../docs/RUNTIME_SECURITY_PRESERVATION.json',import.meta.url),'utf8'))
 const tables={}
 for(const name of Object.keys(historical.tables)){
  assert.match(name,/^[a-z_]+$/)
  tables[name]=(await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY to_jsonb(t)::text)) AS hash FROM public."${name}" t`)).rows[0]
 }
 const indexes=(await pool.query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY indexname")).rows
 const indexDefinitionHash=createHash('sha256').update(JSON.stringify(indexes)).digest('hex')
 await pool.query('ROLLBACK')
 const report={checkedAt:new Date().toISOString(),historicalCheckedAt:historical.checkedAt,historicalSource:'RUNTIME_SECURITY_PRESERVATION.json',algorithm:'md5 of ordered concatenated md5(to_jsonb(row)::text)',tables,matchesHistorical:JSON.stringify(tables)===JSON.stringify(historical.tables),indexDefinitions:indexes.length,indexDefinitionHash,indexesMatchHistorical:indexDefinitionHash===historical.indexDefinitionHash}
 const prefix=process.env.PRESERVATION_REPORT_PREFIX||'SESSION_01B1'
 assert.match(prefix,/^[A-Z0-9_]+$/)
 await writeFile(new URL('../../docs/'+prefix+'_PRESERVATION.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({matchesHistorical:report.matchesHistorical,indexesMatchHistorical:report.indexesMatchHistorical,tablesCompared:Object.keys(tables).length,counts:Object.fromEntries(Object.entries(tables).map(([name,value])=>[name,value.count]))}))
}finally{await pool.end()}
