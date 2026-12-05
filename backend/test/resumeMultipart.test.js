import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {mkdtemp,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createResumesRouter} from '../src/routes/resumes.js'
import {errorHandler} from '../src/utils/httpError.js'

test('real multipart upload accepts one PDF and rejects extra files or text fields',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ghostapply-resume-')),app=express();let processed=0
 app.use((req,res,next)=>{req.user={userId:'synthetic-owner'};next()})
 app.use('/resumes',createResumesRouter({uploadDirectory:directory,resumes:{process:async()=>{processed++;return {resumeSaved:true}}}}));app.use(errorHandler)
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),url='http://127.0.0.1:'+server.address().port+'/resumes/upload'
 try{
  for(const extra of [null,'file','field']){
   const form=new FormData();form.append('resume',new Blob(['%PDF-1.4\nsynthetic'],{type:'application/pdf'}),'resume.pdf')
   if(extra==='file')form.append('resume',new Blob(['%PDF-1.4'],{type:'application/pdf'}),'extra.pdf')
   if(extra==='field')form.append('unwanted','text')
   const response=await fetch(url,{method:'POST',body:form});assert.equal(response.status,extra?400:201)
  }
  assert.equal(processed,1)
  for(let n=0;n<20&&(await readdir(directory)).length;n++)await new Promise(r=>setTimeout(r,10))
  assert.deepEqual(await readdir(directory),[])
 }finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await rm(directory,{recursive:true,force:true})}
})
