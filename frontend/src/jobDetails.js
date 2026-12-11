import {apiRequest} from './api.js'
// Read stored source data only; opening a drawer never runs live discovery or matching.
export async function findStoredJob(match,token,signal){
 const query=(match.company||match.title||'').slice(0,100)
 for(let page=1;page<=10;page++){
  const data=await apiRequest('/api/jobs?'+new URLSearchParams({q:query,page,limit:100,today:false}),{token,signal,cacheMs:60000})
  const found=data.jobs.find(j=>j.id===match.jobId)
  if(found)return found
  if(page*100>=data.total)break
 }
 return null
}
