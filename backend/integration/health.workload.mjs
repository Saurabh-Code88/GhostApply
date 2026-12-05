// Read-only, network-disabled isolation fixture. No database or employer API.
import http from 'node:http'
import {monitorEventLoopDelay,performance} from 'node:perf_hooks'
import {createApp} from '../src/app.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
if(process.env.HEALTH_ISOLATION_FIXTURE!=='true')throw Error('Explicit fixture required')
const histogram=monitorEventLoopDelay({resolution:20});histogram.enable()
let phase='idle',error=null,completed=0
const app=createApp({env:{JWT_SECRET:'isolated-synthetic-secret-at-least-32-bytes',HEALTHCHECK_MODE:'liveness'},prisma:{},pool:{},getDBHealth:()=>{throw Error('Liveness must not probe DB')}})
const embeddings=createRagEmbeddings()
const start=async()=>{
 try{
  phase='model_load';await embeddings.tokenizer()
  phase='inference'
  for(let i=0;i<10;i++){await embeddings.embed(('Python backend APIs and SQL engineering. ').repeat(10));completed++}
  phase='complete'
 }catch{error='WORKLOAD_FAILED';phase='failed'}
}
http.createServer((req,res)=>{
 if(req.url==='/fixture/start'&&req.method==='POST'){res.end('{}');setImmediate(start);return}
 if(req.url==='/fixture/metrics'){res.setHeader('content-type','application/json');res.end(JSON.stringify({phase,error,completed,node:process.version,eventLoopMaxMs:histogram.max/1e6,eventLoopMeanMs:histogram.mean/1e6,eventLoopUtilization:performance.eventLoopUtilization(),rssMiB:process.memoryUsage().rss/1048576}));return}
 app(req,res)
}).listen(3001,'0.0.0.0',()=>console.log('fixture ready'))
