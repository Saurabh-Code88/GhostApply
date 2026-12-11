import test from 'node:test'
import assert from 'node:assert/strict'
import {findStoredJob} from '../src/jobDetails.js'
import {clearSessionReads} from '../src/api.js'
test('stored description lookup finds exact job IDs across pages and never runs discovery',async()=>{
 const original=globalThis.fetch,calls=[]
 globalThis.fetch=async input=>{const u=new URL(input,'http://local');calls.push(u);return Response.json({jobs:calls.length===1?[{id:'different'}]:[{id:'wanted',description:'Stored full description'}],total:130})}
 try{const result=await findStoredJob({company:'Company',jobId:'wanted'},'isolated-contract-token')
 assert.equal(result.description,'Stored full description');assert.equal(calls.length,2)
 assert.ok(calls.every(u=>u.pathname==='/api/jobs'&&u.searchParams.get('limit')==='100'&&u.searchParams.get('q')==='Company'))
 }finally{globalThis.fetch=original;clearSessionReads()}
})
test('missing stored jobs stop at the bounded page limit instead of unbounded requests',async()=>{
 const original=globalThis.fetch;let count=0
 globalThis.fetch=async()=>{count++;return Response.json({jobs:[],total:9000})}
 try{assert.equal(await findStoredJob({company:'Other',jobId:'missing'},'other-isolated-token'),null);assert.equal(count,10)}
 finally{globalThis.fetch=original;clearSessionReads()}
})

