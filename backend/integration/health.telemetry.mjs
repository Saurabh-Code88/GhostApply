// Fixture-only observer, never copied into runtime images. No database queries.
import http from 'node:http'
import {monitorEventLoopDelay,performance} from 'node:perf_hooks'
import {readFile} from 'node:fs/promises'
const target=new URL(process.env.DATABASE_URL)
if(target.hostname!=='postgres'||!/^\/ghostapply_s07_\d+$/.test(target.pathname))throw Error('Disposable health fixture required')
const delay=monitorEventLoopDelay({resolution:20});delay.enable()
const original=http.Server.prototype.emit,health=[]
let serving=false,startupEventLoopMaxMs=null
http.Server.prototype.emit=function(event,...args){
 if(event==='request'){
  const [req,res]=args
  if(req.url==='/__fixture/telemetry'){
   Promise.all(['cpu.stat','cpu.max','memory.peak','memory.swap.max'].map(name=>readFile('/sys/fs/cgroup/'+name,'utf8'))).then(async values=>{
    res.setHeader('content-type','application/json');res.end(JSON.stringify({cpuStat:values[0],cpuMax:values[1],memoryPeakBytes:Number(values[2]),swapMax:values[3],hostLoadAverage:(await readFile('/proc/loadavg','utf8')).trim(),startupEventLoopMaxMs,eventLoopMaxMs:delay.max/1e6,eventLoopMeanMs:delay.mean/1e6,eventLoopP99Ms:delay.percentile(99)/1e6,eventLoopUtilization:performance.eventLoopUtilization(),healthHandlerMs:health.slice(-300)}))
   }).catch(()=>{res.statusCode=503;res.end('{}')})
   return true
  }
  if(req.url==='/health'){if(!serving){serving=true;startupEventLoopMaxMs=delay.max/1e6;delay.reset()}const at=performance.now();res.once('finish',()=>{health.push(performance.now()-at);if(health.length>300)health.shift()})}
 }
 return original.call(this,event,...args)
}
