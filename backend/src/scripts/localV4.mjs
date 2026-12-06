// Dedicated persistent local v4 environment. Never reads the existing .env.
import {randomBytes,createHash} from 'node:crypto'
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
  let matchPending=false
  let preparationPending=false; let workflowPending=false
  try{for(let attempt=0;attempt<20;attempt++){try{const result=await pool.query('SELECT current_database() AS name');if(result.rows[0].name!=='ghostapply_v4_personal')throw Error('Wrong database');ready=true;break}catch{await new Promise(r=>setTimeout(r,1000))}}if(ready){const table=(await pool.query("SELECT to_regclass('public._prisma_migrations') ready")).rows[0].ready;matchPending=!table||!(await pool.query("SELECT 1 FROM _prisma_migrations WHERE migration_name='20261208000000_match_agent' AND finished_at IS NOT NULL AND rolled_back_at IS NULL")).rowCount}}finally{await pool.end()}
  if(!ready)throw Error('Designated local v4 PostgreSQL is not ready; start its isolated compose project first')
  const probe=new pg.Pool({connectionString:url.href,max:1});try{const exists=(await probe.query("SELECT to_regclass('public._prisma_migrations') ready")).rows[0].ready;workflowPending=!exists||!(await probe.query("SELECT 1 FROM _prisma_migrations WHERE migration_name='20261210000000_tracker_orchestration' AND finished_at IS NOT NULL AND rolled_back_at IS NULL")).rowCount;preparationPending=!exists||!(await probe.query("SELECT 1 FROM _prisma_migrations WHERE migration_name='20261209000000_research_applications' AND finished_at IS NOT NULL AND rolled_back_at IS NULL")).rowCount}finally{await probe.end()}
  if(matchPending&&!process.argv.includes('--approve-match-agent-migration'))throw Error('Sprint 2 migration is pending. Review docs/SPRINT_02_MATCH_AGENT.md, verify/back up personal v4, and explicitly approve before using --approve-match-agent-migration')
  if(workflowPending&&!process.argv.includes('--approve-workflow-migration'))throw Error('Sprint 4 migration requires reviewed disposable validation, verified pre-Sprint-4 backup and explicit --approve-workflow-migration approval');
  if(preparationPending&&!process.argv.includes('--approve-preparation-migration'))throw Error('Sprint 3 migration requires its reviewed backup and explicit --approve-preparation-migration flag')
  const verify=spawn(process.execPath,['src/scripts/v4Infrastructure.mjs','verify',...(workflowPending?['--sprint04']:preparationPending?['--sprint03']:[])],{cwd:backend,env:process.env,stdio:'inherit'});const verified=await new Promise(resolve=>verify.on('exit',resolve));if(verified!==0)throw Error('Infrastructure identity verification failed; refusing migration')
  if(matchPending){const backup=JSON.parse(await readFile(new URL('../../../docs/SPRINT_02_V4_IDENTITY_BACKUP.json',import.meta.url),'utf8').catch(()=>'{"verified":false}'));if(!backup.verified||backup.identity?.database!=='ghostapply_v4_personal'||!/^\.cache\/v4-backups\/personal-v4-pre-sprint02-\d+\.dump$/.test(backup.backup?.relativePath??''))throw Error('A verified private personal v4 backup is required first');const bytes=await readFile(new URL('../../'+backup.backup.relativePath,import.meta.url));if(createHash('sha256').update(bytes).digest('hex')!==backup.backup.sha256)throw Error('Backup fingerprint mismatch; refusing migration')}
  if(preparationPending){const backup=JSON.parse(await readFile(new URL('../../../docs/SPRINT_03_V4_IDENTITY_BACKUP.json',import.meta.url),'utf8'));if(!backup.verified||backup.identity?.database!=='ghostapply_v4_personal'||!/^\.cache\/v4-backups\/personal-v4-pre-sprint03-\d+\.dump$/.test(backup.backup?.relativePath??''))throw Error('Verified personal v4 Sprint 3 backup required');const bytes=await readFile(new URL('../../'+backup.backup.relativePath,import.meta.url));if(createHash('sha256').update(bytes).digest('hex')!==backup.backup.sha256)throw Error('Backup fingerprint mismatch')}
  if(workflowPending){const b=JSON.parse(await readFile(new URL('../../../docs/SPRINT_04_V4_IDENTITY_BACKUP.json',import.meta.url),'utf8'));if(!b.verified||b.identity?.database!=='ghostapply_v4_personal'||!/^\.cache\/v4-backups\/personal-v4-pre-sprint04-\d+\.dump$/.test(b.backup?.relativePath??''))throw Error('Verified Sprint 4 backup required');const bytes=await readFile(new URL('../../'+b.backup.relativePath,import.meta.url));if(createHash('sha256').update(bytes).digest('hex')!==b.backup.sha256)throw Error('Backup fingerprint mismatch')}
  const child=spawn(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:process.env,stdio:'inherit'});child.on('exit',code=>{process.exitCode=code??1})
 }else{
  if(process.argv.includes('--matches')){const probe=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:1000});try{if(!(await probe.query("SELECT to_regclass('public.match_runs') IS NOT NULL ready")).rows[0].ready)throw Error('Match migration is not applied; review and approve it first')}finally{await probe.end()}process.env.MATCH_AGENT_ENABLED='true'}
  if(process.argv.includes('--preparation')){const probe=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:1000});try{if(!(await probe.query("SELECT to_regclass('public.application_packages') IS NOT NULL ready")).rows[0].ready)throw Error('Research/Application migration is not applied')}finally{await probe.end()}process.env.MATCH_AGENT_ENABLED='true';process.env.PREPARATION_AGENT_ENABLED='true'}
  if(process.argv.includes('--workflow')){const p=new pg.Pool({connectionString:url.href,max:1});try{if(!(await p.query("SELECT to_regclass('public.workflow_runs') IS NOT NULL ready")).rows[0].ready)throw Error('Sprint 4 migration is not yet approved/applied')}finally{await p.end()}Object.assign(process.env,{MATCH_AGENT_ENABLED:'true',PREPARATION_AGENT_ENABLED:'true',WORKFLOW_AGENT_ENABLED:'true'})}
  const {startServer}=await import('../index.js'),{server,close}=await startServer({host:'127.0.0.1'})
  console.log('GhostApply personal v4 listening on loopback port '+server.address().port)
  let closing=false;const stop=()=>{if(!closing){closing=true;close().catch(()=>{process.exitCode=1})}}
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
 }
}else throw Error('Use: node src/scripts/localV4.mjs init|migrate|start')
