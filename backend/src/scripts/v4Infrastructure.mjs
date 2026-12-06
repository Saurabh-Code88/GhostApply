// Read-only identity verification and private backup; never targets v3 resources.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import dotenv from 'dotenv'
import pg from 'pg'
const exec=promisify(execFile),command=process.argv[2],root=new URL('../../',import.meta.url)
const phase=process.argv.includes('--sprint04')?'04':process.argv.includes('--sprint03')?'03':'02'
if(!['verify','backup'].includes(command))throw Error('Use verify or backup; this tool does not mutate infrastructure or apply migrations')
const env=dotenv.parse(await readFile(new URL('.env.v4.local',root),'utf8')),url=new URL(env.DATABASE_URL)
if(url.hostname!=='127.0.0.1'||url.port!=='5434'||url.pathname!=='/ghostapply_v4_personal'||url.username!=='ghostapply_v4')throw Error('Personal v4 database identity mismatch')
const expected={project:'ghostapply-v4-personal',container:'ghostapply-v4-personal-postgres',volume:'ghostapply_v4_personal_data',database:'ghostapply_v4_personal',owner:'ghostapply_v4',port:5434}
const docker=async args=>JSON.parse((await exec('docker',args,{maxBuffer:1024*1024,timeout:10000})).stdout)
const [container]=await docker(['inspect',expected.container]),[volume]=await docker(['volume','inspect',expected.volume])
if(container.Name!=='/'+expected.container||container.Config.Labels?.['com.docker.compose.project']!==expected.project||container.Config.Labels?.['com.docker.compose.service']!=='postgres'||!container.Mounts.some(m=>m.Name===expected.volume&&m.Destination==='/var/lib/postgresql/data')||!container.NetworkSettings.Ports['5432/tcp']?.some(p=>p.HostIp==='127.0.0.1'&&p.HostPort==='5434')||volume.Name!==expected.volume)throw Error('Personal v4 container/project/mount/port mismatch; operation refused')
const pool=new pg.Pool({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:3000})
let database
try{database=(await pool.query("SELECT current_database() name,current_user owner,(SELECT count(*)::int FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) migrations")).rows[0];if(database.name!==expected.database||database.owner!==expected.owner)throw Error('Connected database owner/name mismatch')}finally{await pool.end()}
const report={checkedAt:new Date().toISOString(),identity:expected,verified:true,migrations:database.migrations,volumeDesignation:'Explicitly designated external personal v4 volume; original historical Compose creation label is not used as permission to select other resources',v3Touched:false}
if(command==='backup'){
 const directory=new URL('.cache/v4-backups/',root);await mkdir(directory,{recursive:true});const name='personal-v4-pre-sprint'+phase+'-'+Date.now()+'.dump',path=new URL(name,directory)
 const {stdout}=await exec('docker',['exec',expected.container,'pg_dump','-U',expected.owner,'-d',expected.database,'-Fc'],{encoding:'buffer',maxBuffer:128*1024*1024,timeout:120000});if(stdout.length<100)throw Error('Empty backup');await writeFile(path,stdout,{flag:'wx',mode:0o600})
 // Validate the archive directory without restoring or writing any database.
 const child=await import('node:child_process');await new Promise((resolve,reject)=>{const p=child.spawn('docker',['exec','-i',expected.container,'pg_restore','--list'],{stdio:['pipe','ignore','pipe']});p.stdin.end(stdout);p.on('error',reject);p.on('close',code=>code===0?resolve():reject(Error('Backup archive validation failed')))})
 report.backup={relativePath:'.cache/v4-backups/'+name,bytes:stdout.length,sha256:createHash('sha256').update(stdout).digest('hex'),archiveDirectoryValidated:true,containsPrivateData:true,committable:false}
}
await writeFile(new URL('../../../docs/SPRINT_'+phase+'_V4_IDENTITY'+(command==='backup'?'_BACKUP':'')+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report))
