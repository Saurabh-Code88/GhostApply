import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
import {createGreenhouse} from '../services/greenhouse.js'
import {normalizeJob} from '../utils/jobDocument.js'
import {reviewExperience} from '../utils/jobClassification.js'
import {discoveryCoverage} from '../utils/discoveryCoverage.js'
import {greenhouseBoards,validateGreenhouseBoards} from '../config/greenhouse.js'

// Explicit research only: no database, private environment, inference or generation imports.
export async function researchGreenhouse({boards,request=fetch,limit=25,concurrency=2}={}) {
  if(!Array.isArray(boards)||!Number.isInteger(limit)||limit<1||limit>100||boards.length>limit||!Number.isInteger(concurrency)||concurrency<1||concurrency>2)throw new Error('Research requires 1-100 boards and concurrency 1-2 within an explicit request budget')
  validateGreenhouseBoards(boards)
  const results=new Array(boards.length),examples=[];let next=0,requests=0
  const started=performance.now()
  await Promise.all(Array.from({length:Math.min(concurrency,boards.length)},async()=>{
    while(next<boards.length){const index=next++,company=boards[index],t=performance.now();let httpStatus=null
      const provider=createGreenhouse({request:async(...args)=>{requests++;const response=await request(...args);httpStatus=response.status;return response}})
      const base={name:company.name,token:company.token,endpoint:`https://boards-api.greenhouse.io/v1/boards/${company.token}/jobs?content=true`}
      try{
        const raw=await provider.board(company),jobs=[];let invalidRecords=0
        for(const item of raw){try{const job=normalizeJob(item,company);if(job.relevant)jobs.push(job)}catch{invalidRecords++}}
        const coverage=discoveryCoverage(jobs)
        results[index]={...base,httpStatus,status:raw.length?'valid':'empty',vacancies:raw.length,invalidRecords,coverage,durationMs:Math.round(performance.now()-t)}
        for(const job of jobs.filter(j=>['india','india_remote'].includes(j.locationEligibility)&&['internship','entry_level','junior'].includes(j.experienceLevel)).sort((a,b)=>a.experienceLevel==='junior'?1:b.experienceLevel==='junior'?-1:0).slice(0,3)){
          if(examples.length<50){const review=reviewExperience(job.title,job.description);examples.push({token:company.token,title:job.title,location:job.location,experienceLevel:job.experienceLevel,minimumYears:review.minimumYears,maximumYears:review.maximumYears,url:job.url})}
        }
      }catch(error){results[index]={...base,httpStatus,status:httpStatus===404?'invalid':'unavailable',code:error.code||'RESEARCH_FAILED',vacancies:0,durationMs:Math.round(performance.now()-t)}}
    }
  }))
  return {checkedAt:new Date().toISOString(),readOnly:true,requests,concurrency,timeoutMs:15000,durationMs:Math.round(performance.now()-started),boardsChecked:boards.length,validBoards:results.filter(b=>['valid','empty'].includes(b.status)).length,emptyBoards:results.filter(b=>b.status==='empty').length,results,examples}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  if(args.length!==5||args[0]!=='--public-read-only'||args[1]!=='--limit'||!/^\d+$/.test(args[2])||args[3]!=='--profile')throw new Error('Use --public-read-only --limit 1-100 --profile baseline|fresher|early_career|inventory')
  const boards=args[4]==='inventory'?JSON.parse(await readFile(new URL('../config/greenhouseBoards.json',import.meta.url),'utf8')):greenhouseBoards({GREENHOUSE_BOARD_PROFILE:args[4]})
  console.log(JSON.stringify(await researchGreenhouse({boards,limit:Number(args[2])}),null,2))
}
