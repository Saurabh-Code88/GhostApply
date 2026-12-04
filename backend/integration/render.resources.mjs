import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const {stdout}=await promisify(execFile)('docker',['run','--rm','--network','none','--memory','512m','--memory-swap','512m','--cpus','0.1','--mount',`type=bind,src=${root}integration,dst=/app/integration,readonly`,'ghostapply-s07-backend:local','node','integration/production.inference.js','--cached-only'],{timeout:300000,maxBuffer:1024*1024})
const report={checkedAt:new Date().toISOString(),memoryLimitMiB:512,cpuQuota:0.1,swap:false,network:'none',bundledAssets:true,...JSON.parse(stdout)}
await writeFile(new URL('../../docs/SESSION_07_RESOURCES.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2))
