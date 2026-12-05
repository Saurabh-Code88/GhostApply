import test from 'node:test'
import assert from 'node:assert/strict'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
const secret='offline-application-evidence-secret-32-bytes',owner='u_1700000000000_linkfixture'
test('missing Lever/Ashby application URLs stay unknown while hosted evidence remains available',async t=>{
 const jobs=['lever','ashby','greenhouse'].map(source=>({id:source,source,url:`https://example.invalid/${source}/listing`,applicationUrl:null,providerMetadata:{hostedUrl:`https://example.invalid/${source}/original`}}))
 const queries=[]
 const prisma={user:{findUnique:async()=>({id:owner})},job:{findMany:async q=>{queries.push(q);return jobs},count:async()=>3}}
 const app=createApp({prisma,env:{JWT_SECRET:secret},getDBHealth:async()=>({db:'up',vector:'ready'})})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}))
 const request=path=>fetch('http://127.0.0.1:'+server.address().port+path,{headers:{Authorization:'Bearer '+accessToken(owner,secret)}})
 const response=await request('/api/jobs?provider=lever');assert.equal(response.status,200)
 const {jobs:returned}=await response.json();assert.equal(returned[0].applicationUrl,null);assert.equal(returned[1].applicationUrl,null)
 assert.equal(returned[0].hostedUrl,jobs[0].providerMetadata.hostedUrl);assert.equal(returned[2].applicationUrl,jobs[2].url)
 assert.equal(queries[0].where.userId,owner);assert.equal(queries[0].where.source,'lever');assert.deepEqual(queries[0].where.availability,{notIn:['missing','closed']})
 assert.equal((await request('/api/jobs?provider=legacy')).status,400)
 assert.equal((await request('/api/jobs?userId=someone-else')).status,400)
})
