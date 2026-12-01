import {spawn} from 'node:child_process'
import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
if(process.argv[2]!=='--cached-only')throw Error('Use --cached-only')
const root=fileURLToPath(new URL('../',import.meta.url)),results=[]
for(const memoryMiB of [256,512,1024]){
 const args=['run','--rm','--network','none','--memory',memoryMiB+'m','--memory-swap',memoryMiB+'m','--cpus','1',
  '--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,
  '--mount',`type=bind,src=${root}.cache/models,dst=/app/.cache/models,readonly`,
  'ghostapply-s06d-backend:local','node','integration/production.inference.js','--cached-only']
 const result=await new Promise(resolve=>{
  const child=spawn('docker',args,{stdio:['ignore','pipe','pipe']});let stdout='',stderr=''
  child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b)
  child.on('error',()=>resolve({memoryMiB,passed:false,error:'Docker process unavailable'}))
  child.on('exit',code=>{let measurements;try{measurements=JSON.parse(stdout)}catch{}resolve({memoryMiB,passed:code===0,exitCode:code,measurements,...(code?{diagnostic:stderr.slice(-1500)}:{})})})
 })
 results.push(result);console.log(JSON.stringify(result))
}
await writeFile(new URL('../../docs/SESSION_06D_RESOURCES.json',import.meta.url),JSON.stringify({checkedAt:new Date().toISOString(),mode:'one CPU Linux cgroup hard limits, swap disabled, cached public model read-only, synthetic text/board responses; no private data',results},null,2)+'\n')
if(!results.some(r=>r.passed))process.exitCode=1
