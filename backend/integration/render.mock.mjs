// Test-only preload. The fixture guard prevents accidental use against a real DB.
import https from 'node:https'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
const target=new URL(process.env.DATABASE_URL)
if(target.hostname!=='postgres'||!/^\/ghostapply_s07_\d+$/.test(target.pathname))throw Error('Disposable Render fixture required')
globalThis.fetch=async input=>{
 const url=new URL(String(input))
 if(url.hostname!=='boards-api.greenhouse.io'||!/^\/v1\/boards\/[a-z0-9_-]+\/jobs$/.test(url.pathname))throw Error('Network forbidden in fixture')
 await new Promise(r=>setTimeout(r,100))
 return Response.json({jobs:Array.from({length:4},(_,i)=>({id:9000+i,title:'Software Engineering Intern',location:{name:'Bengaluru, India'},absolute_url:`https://example.invalid/${url.pathname.split('/')[3]}/${9000+i}`,content:'<h2>Required qualifications</h2><p>Python backend API and PostgreSQL skills are required. Fresh graduates with zero to two years of experience may apply.</p>'}))})
}
// The v4 transport uses native HTTPS to pin DNS. Keep all fixture traffic in
// process, including native requests; the production image excludes this preload.
https.get=(input,options,callback)=>{
 const request=new EventEmitter()
 setTimeout(async()=>{
  try {
   const response=await globalThis.fetch(input)
   const body=Readable.from([Buffer.from(await response.text())])
   body.statusCode=response.status;body.headers={'content-type':'application/json'}
   callback(body)
  }catch(error){request.emit('error',error)}
 },0)
 return request
}
