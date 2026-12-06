import {writeFile,mkdir} from 'node:fs/promises'
import {createCareerTransport} from '../services/careerTransport.js'
import {extractCareerPage} from '../services/careerExtraction.js'
const urls=['https://www.visdum.com/career/frontend-developer','https://visiblaze.com/pages/careers.html','https://corpswell.com/career/backend-developer/','https://www.xupyter.com/careers/7','https://www.gwayerp.com/careers/view/26','https://enerlly.freshteam.com/jobs/uzlHp5imdIGT/Back-end%20Python%20Developer','https://bnqintech.com/careers']
await mkdir('.cache/recovery',{recursive:true})
for(let i=process.argv.includes('--extra')?3:0;i<urls.length;i++){
 const url=urls[i],target=new URL(url),transport=createCareerTransport({request:(value,options)=>{const u=new URL(value);if(u.origin!==target.origin||![target.pathname,'/robots.txt'].includes(u.pathname))throw Error('UNAPPROVED_RESEARCH_URL');return fetch(value,{...options,headers:{...options.headers,'Accept-Encoding':'identity'}})},timeoutMs:15000})
 try{const page=await transport.page(url);await writeFile(`.cache/recovery/career-${i}.html`,page.text);const data=extractCareerPage(page.text,page.url);await writeFile(`.cache/recovery/career-${i}.json`,JSON.stringify(data));console.log(JSON.stringify({url,status:page.status,jobs:data.jobs,links:data.links.filter(l=>/job|career|apply/i.test(l.url)).slice(0,15)}))}catch(e){console.log(JSON.stringify({url,error:e.code??e.message}))}finally{transport.close()}
}
