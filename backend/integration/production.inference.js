// Run in a disposable Linux container with ONLY the cached public MiniLM assets mounted.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {performance} from 'node:perf_hooks'
import {cachedEmbeddings} from './rag.inference.js'
import {ragConfig} from '../src/config/rag.js'
import {createGreenhouse} from '../src/services/greenhouse.js'
if(process.argv[2]!=='--cached-only')throw Error('Use --cached-only')
globalThis.fetch=()=>{throw Error('Network forbidden')}
const started=performance.now(),idleRssMiB=process.memoryUsage().rss/1048576
const config=ragConfig({}),background=cachedEmbeddings(config,{lowPriority:true})
const loadStart=performance.now();await background.tokenizer();const modelInitializationMs=performance.now()-loadStart
const samples=Array.from({length:4},(_,i)=>`Required Python backend API and SQL development skills. Example ${i}. `.repeat(12))
const batchStart=performance.now();const vectors=await background.embedBatch(samples);const batchMs=performance.now()-batchStart
assert.ok(vectors.every(v=>v.length===384))
const parallelStart=performance.now()
const pending=background.embedBatch(samples)
const queryStart=performance.now(),query=await background.foreground.embed('Python backend API engineering')
const foregroundDuringBackgroundMs=performance.now()-queryStart
await pending;assert.equal(query.length,384)
const combinedMs=performance.now()-parallelStart
const fetchStarted=performance.now()
let requests=0,active=0,peak=0
const provider=createGreenhouse({concurrency:2,request:async()=>{
 requests++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,2));active--
 return Response.json({jobs:Array.from({length:80},(_,i)=>({id:i+1,title:'Software Engineer I',location:{name:'Bengaluru, India'},absolute_url:`https://example.invalid/jobs/${i+1}`,content:'<h2>Required qualifications</h2><p>0–2 years of professional software development experience. '+('Python backend API engineering and SQL skills. '.repeat(60))+'</p>'}))})
}})
const [boards]=await Promise.all([provider.retrieve(Array.from({length:23},(_,i)=>({name:'Synthetic '+i,token:'synthetic'+i}))),background.foreground.embed('Python API jobs')])
assert.equal(boards.reduce((n,b)=>n+b.retrieved,0),1840)
const syntheticExpandedFetch={boards:23,vacancies:1840,retainedDocuments:boards.reduce((n,b)=>n+b.jobs.length,0),requests,peakNetworkConcurrency:peak,durationMs:performance.now()-fetchStarted}
const cgroup=async name=>{try{return Number((await readFile('/sys/fs/cgroup/'+name,'utf8')).trim())/1048576}catch{return null}}
console.log(JSON.stringify({mode:'synthetic cached-only Linux inference; no provider calls or database',node:process.version,architecture:process.arch,
 idleRssMiB,modelInitializationMs,batchMs,textsPerSecond:4/(batchMs/1000),foregroundDuringBackgroundMs,combinedMs,
 totalMs:performance.now()-started,rssMiB:process.memoryUsage().rss/1048576,peakRssMiB:process.resourceUsage().maxRSS/1024,
 cgroupCurrentMiB:await cgroup('memory.current'),cgroupPeakMiB:await cgroup('memory.peak'),syntheticExpandedFetch,networkRequests:0},null,2))
