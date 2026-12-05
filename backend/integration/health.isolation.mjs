import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const exec=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url)),runs=[]
if(process.argv[2]!=='--disposable-session01b2')throw Error('Explicit opt-in required')
const docker=async args=>(await exec('docker',args,{timeout:120000,maxBuffer:1024*1024})).stdout.trim()
for(const [label,image] of [['v3','ghostapply-runtime:local'],['v4','ghostapply-01b1-runtime:validation']]){
 const container='ghostapply-01b2-isolation-'+label+'-'+Date.now(),samples=[]
 const report={label,image,container,samples};runs.push(report)
 try{
  await docker(['run','-d','--name',container,'--network','none','--no-healthcheck','--memory','512m','--memory-swap','512m','--cpus','0.1','-e','HEALTH_ISOLATION_FIXTURE=true','--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,'--mount',`type=bind,src=${root}src/scripts/healthcheck.sh,dst=/tmp/healthcheck.sh,readonly`,image,'node','integration/health.workload.mjs'])
  // Network none: all HTTP measurement happens via exec. Each probe returns its
  // own HTTP timing; host wall time additionally includes Docker/process startup.
  for(let i=0;i<120;i++){try{await docker(['exec',container,'timeout','4s','bash','/tmp/healthcheck.sh']);break}catch{await new Promise(r=>setTimeout(r,500))}}
  const sample=async(type,args)=>{
   const at=performance.now();let output='',ok=true
   try{output=await docker(['exec',container,...args])}catch{ok=false}
   samples.push({phase:report.phase,type,wallMs:performance.now()-at,ok,...(output.startsWith('{')?{details:JSON.parse(output)}:{})})
  }
  report.phase='idle'
  for(let i=0;i<2;i++){
   await sample('docker_exec_true',['/usr/bin/true'])
   await sample('node_startup',['node','-e','process.exit(0)'])
   await sample('node_http',['node','src/scripts/healthcheck.js'])
   await sample('bash_http',['timeout','4s','bash','/tmp/healthcheck.sh'])
  }
  report.cpuBefore=await docker(['exec',container,'cat','/sys/fs/cgroup/cpu.stat','/proc/loadavg'])
  await docker(['exec',container,'node','-e',"require('http').request({host:'127.0.0.1',port:3001,path:'/fixture/start',method:'POST'},r=>r.resume()).end()"])
  report.phase='model_load_or_inference'
  // Alternate probes under identical real bundled-model work in each image.
  for(let i=0;i<3;i++){
   await sample('bash_http',['timeout','4s','bash','/tmp/healthcheck.sh'])
   await sample('node_http',['node','src/scripts/healthcheck.js'])
   await sample('docker_exec_true',['/usr/bin/true'])
  }
  report.metrics=JSON.parse(await docker(['exec',container,'node','-e',"require('http').get('http://127.0.0.1:3001/fixture/metrics',r=>r.pipe(process.stdout))"]))
  report.cpuAfter=await docker(['exec',container,'cat','/sys/fs/cgroup/cpu.stat','/sys/fs/cgroup/memory.peak','/proc/loadavg'])
 }finally{await docker(['logs',container]).then(s=>writeFile(new URL('../.cache/'+container+'.log',import.meta.url),s)).catch(()=>{});await docker(['rm','-f',container]);report.removed=true}
 await writeFile(new URL('../../docs/SESSION_01B2_ISOLATION.json',import.meta.url),JSON.stringify({runs},null,2)+'\n')
 console.log(JSON.stringify(report,null,2))
}
