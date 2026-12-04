import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
const exec=promisify(execFile)
for(const status of [200,503])test(`runtime HTTP health probe exits ${status===200?'success':'failure'} on ${status}`,async()=>{
 const server=createServer((req,res)=>{assert.equal(req.url,'/health');res.writeHead(status);res.end('{}')})
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 try{
  const run=exec(process.execPath,[fileURLToPath(new URL('../src/scripts/healthcheck.js',import.meta.url))],{env:{...process.env,PORT:String(server.address().port)},timeout:10000})
  if(status===200)await run
  else await assert.rejects(run,e=>e.code===1)
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})
