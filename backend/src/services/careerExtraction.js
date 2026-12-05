import {Parser} from 'htmlparser2'
// No script execution. Only bounded declared job records, microdata, and links.
export function extractCareerPage(html,base){
 const links=[],jobs=[],structured=[],stack=[];let script=null,micro=null,prop=null,nodes=0,main=null,heading=null,title='',siteName='',apply=null
 const addLink=(value,kind)=>{if(typeof value!=='string'||links.length>=200)return;try{const u=new URL(value,base);if(u.protocol==='https:')links.push({url:u.href,kind})}catch{}}
 function visit(value,key='',depth=0){if(++nodes>3000||depth>12||!value||typeof value!=='object')return
  if(Array.isArray(value)){for(const v of value.slice(0,200))visit(v,key,depth+1);return}
  const types=[value['@type']].flat();if(types.some(t=>typeof t==='string'&&/(?:^|\/)JobPosting$/.test(t)))jobs.push({raw:value,method:'json_ld'})
  else if(['jobs','jobPostings','positions'].includes(key)&&typeof value.title==='string'&&typeof value.description==='string'&&typeof value.url==='string')jobs.push({raw:value,method:'embedded_job_metadata'})
  if(typeof value.url==='string')addLink(value.url,'structured_url')
  for(const [k,v] of Object.entries(value))visit(v,k,depth+1)
 }
 const parser=new Parser({onopentag(name,attrs){stack.push(name)
  if(name==='meta'&&['og:site_name','application-name'].includes(attrs.property??attrs.name))siteName=attrs.content??''
  if(['main','article'].includes(name)&&!main)main={depth:stack.length,text:''}
  if(name==='h1')heading={depth:stack.length,text:''}
  if(main&&['p','div','h1','h2','h3','li','br','dt','dd','section'].includes(name))main.text+='\n'
  if(main&&name==='a'&&attrs.href)apply={depth:stack.length,href:attrs.href,text:''}
  if(['a','iframe','script','link'].includes(name))addLink(attrs.href??attrs.src,name==='iframe'?'embedded_board':name==='script'?'script_url':'official_link')
  if(name==='script'&&/^(application\/(?:ld\+)?json)$/i.test(attrs.type??''))script={depth:stack.length,text:'',type:attrs.type}
  if(attrs.itemscope!==undefined&&/schema.org\/JobPosting/.test(attrs.itemtype??''))micro={depth:stack.length,raw:{'@type':'JobPosting'}}
  if(micro&&attrs.itemprop){const key=attrs.itemprop;if(['title','description','employmentType','datePosted','url','name','jobLocation'].includes(key)){prop={key,depth:stack.length,text:attrs.content??attrs.href??''};if(attrs.content||attrs.href){micro.raw[key]=prop.text;prop=null}}}
 },ontext(text){if(script&&script.text.length<2*1024*1024)script.text+=text;if(prop)prop.text+=text
  if(heading)heading.text+=text;if(apply)apply.text+=text
  if(main&&!main.complete&&!stack.some(t=>['script','style','nav','footer','header','form'].includes(t))&&main.text.length<200000)main.text+=text
 },onclosetag(name){
  if(heading&&heading.depth===stack.length){title=heading.text.trim();heading=null}
  if(apply&&apply.depth===stack.length){if(/^(?:apply|apply now|apply for (?:this|the) (?:role|job)|apply for this position)$/i.test(apply.text.trim()))addLink(apply.href,'application_link');apply=null}
  if(script&&name==='script'&&script.depth===stack.length){structured.push(script.text);script=null}
  if(prop&&prop.depth===stack.length){micro.raw[prop.key]=prop.text;prop=null}
  if(micro&&micro.depth===stack.length){jobs.push({raw:micro.raw,method:'html_microdata'});micro=null}
  if(main&&main.depth===stack.length)main.complete=true
  stack.pop()
 }},{decodeEntities:true})
 parser.end(html)
 for(const value of structured){try{visit(JSON.parse(value))}catch{}}
 try{if(/^\s*[\[{]/.test(html))visit(JSON.parse(html))}catch{}
 // Conservative single-job HTML fallback, never infers a job from a title-only
 // vacancy card. Requires a job-detail path, main/article content, a role heading
 // and explicit qualification/responsibility sections. Unknown fields stay absent.
 const body=links.some(l=>l.kind==='application_link')?(main?.text.replace(/[\t ]+/g,' ').replace(/\n\s*\n/g,'\n').trim()??''):''
 if(!jobs.length&&/\/(?:careers?|jobs?|positions?)\/[^/?#]+/.test(new URL(base).pathname)&&title&&body.length>=200&&body.length<200000&&/responsibilit|qualifications|requirements|what you(?:'|’)ll|about (?:the |this )?role/i.test(body)){
  const location=body.match(/(?:^|\n)\s*Location\s*:?\s*\n?([^\n]{2,150})/i)?.[1]?.trim()
  const employment=body.match(/(?:^|\n)\s*(?:Employment type|Job type)\s*:?\s*\n?([^\n]{2,80})/i)?.[1]?.trim()
  jobs.push({method:'conservative_job_detail_html',raw:{'@type':'JobPosting',title,description:body,url:base,hiringOrganization:siteName?{name:siteName}:undefined,jobLocation:location?{address:location}:undefined,employmentType:employment,applicationUrl:links.find(l=>l.kind==='application_link')?.url}})
 }
 return {links,jobs:jobs.slice(0,200),truncated:jobs.length>200||nodes>3000}
}
