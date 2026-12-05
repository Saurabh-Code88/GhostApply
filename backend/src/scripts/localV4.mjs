// Dedicated persistent local v4 environment. Never reads the existing .env.
import {randomBytes} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import dotenv from 'dotenv'
import pg from 'pg'
const file=new URL('../../.env.v4.local',import.meta.url),backend=fileURLToPath(new URL('../../',import.meta.url)),command=process.argv[2]
if(command==='init'){
 const password=randomBytes(32).toString('hex'),secret=randomBytes(48).toString('hex')
 const value=`NODE_ENV=development\nV4_POSTGRES_PASSWORD=${password}\nDATABASE_URL=postgresql://ghostapply_v4:${password}@127.0.0.1:5434/ghostapply_v4_personal?connection_limit=2&pool_timeout=5\nJWT_SECRET=${secret}\nPORT=3002\nFRONTEND_URL=http://127.0.0.1:5180\nMULTISOURCE_HUNTS_ENABLED=true\nREGISTRATION_ENABLED=true\nRAG_IDLE_MODE=on_demand\nEMBEDDING_PROVIDER=local\n`
 try{await writeFile(file,value,{flag:'wx',mode:0o600});console.log('Created private .env.v4.local; existing v3 configuration unchanged.')}catch(e){if(e.code==='EEXIST')console.log('Existing private v4 configuration retained.');else throw e}
}else if(['migrate','start'].includes(command)){
 const settings=dotenv.parse(await readFile(file,'utf8')),url=new URL(settings.DATABASE_URL)
 if(url.hostname!=='127.0.0.1'||url.port!=='5434'||url.pathname!=='/ghostapply_v4_personal'||settings.NODE_ENV!=='development'||settings.MULTISOURCE_HUNTS_ENABLED!=='true')throw Error('Refusing: expected designated local v4 database only')
 Object.assign(process.env,settings)
 if(command==='migrate'){
  const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:1000});let ready=false
  try{for(let attempt=0;attempt<20;attempt++){try{const result=await pool.query('SELECT current_database() AS name');if(result.rows[0].name!=='ghostapply_v4_personal')throw Error('Wrong database');ready=true;break}catch{await new Promise(r=>setTimeout(r,1000))}}}finally{await pool.end()}
  if(!ready)throw Error('Designated local v4 PostgreSQL is not ready; start its isolated compose project first')
  const child=spawn(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:process.env,stdio:'inherit'});child.on('exit',code=>{process.exitCode=code??1})
 }else{
  const {startServer}=await import('../index.js'),{server,close}=await startServer({host:'127.0.0.1'})
  console.log('GhostApply personal v4 listening on loopback port '+server.address().port)
  let closing=false;const stop=()=>{if(!closing){closing=true;close().catch(()=>{process.exitCode=1})}}
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
 }
}else throw Error('Use: node src/scripts/localV4.mjs init|migrate|start')
