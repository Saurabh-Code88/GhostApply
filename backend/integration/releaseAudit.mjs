// Local-only redacted heuristic scan. Never prints matched values or exports blobs.
import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/')
const git=(...args)=>execFileSync('git',['-c',`safe.directory=${root.replace(/[\\/]$/,'')}`,...args],{cwd:root,maxBuffer:64*1024*1024})
const commits=git('rev-list','HEAD','--not','--remotes').toString().trim().split('\n').filter(Boolean)
const outgoing=git('rev-list','--objects','HEAD','--not','--remotes').toString().trim().split('\n')
const current=git('ls-tree','-r','HEAD').toString().trim().split('\n').map(row=>{const [meta,name]=row.split('\t');return meta.split(' ')[2]+' '+name})
const objects=[...new Set([...outgoing,...current])]
const findings=[],review=[];let blobs=0
const secretPatterns=[['private_key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],['provider_key',/\b(?:gsk_[A-Za-z0-9]{32,}|ghp_[A-Za-z0-9]{30,}|hf_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16})\b/],['jwt',/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/],['personal_email_review',/\b[A-Z0-9._%+-]+@(?:gmail|outlook|hotmail|yahoo)\.[A-Z]{2,}\b/i]]
for(const entry of objects){
 const space=entry.indexOf(' ');if(space<0)continue
 const oid=entry.slice(0,space),name=entry.slice(space+1)
 if(git('cat-file','-t',oid).toString().trim()!=='blob')continue
 blobs++
 if(/(?:^|\/)(?:\.env(?:\.[^/]*)?|[^/]*\.(?:dump|backup|pdf|p12|pfx)|\.gmail_token\.json|\.linkedin_session\.json)$/.test(name)&&!/(?:example|template)$/.test(name))findings.push({path:name,type:'private_filename',blob:oid})
 const bytes=git('cat-file','blob',oid)
 if(bytes.includes(0))continue
 const text=bytes.toString('utf8')
 for(const [type,pattern] of secretPatterns)if(pattern.test(text))findings.push({path:name,type,blob:oid})
 // Database URLs require manual placeholder/synthetic classification; never log values.
 if(/postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@]+@/.test(text))review.push({path:name,type:'database_url_review',blob:oid})
}
const tracked=git('ls-files').toString().trim().split('\n')
const working=git('ls-files','--cached','--others','--exclude-standard').toString().trim().split('\n')
for(const name of working){
 let bytes;try{bytes=await readFile(new URL(name,new URL('../../',import.meta.url)))}catch{continue}
 if(bytes.includes(0))continue
 for(const [type,pattern] of secretPatterns)if(pattern.test(bytes.toString('utf8')))findings.push({path:name,type,scope:'current working file'})
}
const report={checkedAt:new Date().toISOString(),scope:'All HEAD tracked files plus outgoing objects absent from locally available remote refs and non-ignored current working files; no fetch',outgoingCommits:commits.length,uniqueBlobsScanned:blobs,trackedFiles:tracked.length,workingFilesScanned:working.length,findings,databaseUrlReview:review,limitations:'Heuristic scan cannot prove absence of secrets or identify every personal fact. Public job evidence and synthetic profiles need contextual review. No private .env read, no network or matched values emitted.'}
await writeFile(new URL('../../docs/SESSION_07_RELEASE_AUDIT.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({outgoingCommits:commits.length,blobs,findings:findings.length,databaseUrlReview:review.length}))
