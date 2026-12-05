// Linux image contract for the actual Docker probe. No database/model/network.
import assert from 'node:assert/strict'
import http from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const exec=promisify(execFile),samples=[]
assert.notEqual(process.getuid(),0)
const invoke=async port=>{
 const at=performance.now();let code=0
 try{await exec('/usr/bin/timeout',['--kill-after=1s','4s','/usr/bin/bash','src/scripts/healthcheck.sh'],{env:{...process.env,PORT:String(port)},timeout:15000})}catch(error){code=error.code}
 return {code,wallMs:performance.now()-at}
}
for(const status of [200,204,302,503,'stall']){
 const server=http.createServer((req,res)=>{assert.equal(req.url,'/health');if(status!=='stall'){res.writeHead(status);res.end()}})
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 try{const result=await invoke(server.address().port);if(status===200||status===204)assert.equal(result.code,0);else assert.notEqual(result.code,0);if(status==='stall')assert.equal(result.code,124);samples.push({status,...result})}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
}
for(const port of ['0','65536','abc','1;id','-1'])assert.notEqual((await invoke(port)).code,0)
// Closed loopback socket must fail rather than report artificial success.
assert.notEqual((await invoke(1)).code,0)
console.log(JSON.stringify({passed:true,nonRoot:true,samples,rejectedInvalidPorts:5,closedSocketRejected:true}))
