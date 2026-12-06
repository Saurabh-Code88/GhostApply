import {Parser} from 'htmlparser2'
import {createHash} from 'node:crypto'
import {qualificationClauses} from './qualificationEvidence.js'
import {skillsIn} from './queryIntent.js'
import {publicCareerUrl} from './careerTransport.js'
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
export const researchHash=data=>createHash('sha256').update(JSON.stringify(stable(data))).digest('hex')
export function extractCompanyPage(html,url){
 const paragraphs=[],scripts=[],stack=[],publishedContacts=[];let text='',script=null,heading='',headingText='',nodes=0,anchor=null
 const push=()=>{const value=text.replace(/\s+/g,' ').trim();if(value.length>20&&value.length<=3000&&paragraphs.length<120)paragraphs.push({heading,text:value});text=''}
 const parser=new Parser({onopentag(name,attrs){stack.push(name);if(name==='a'&&/^mailto:/i.test(attrs.href??'')&&!stack.some(n=>['nav','footer','header'].includes(n)))anchor={href:attrs.href,text:''};if(name==='script'&&attrs.type==='application/ld+json')script='';if(/^h[1-3]$/.test(name)){push();headingText=''}if(['p','li','div','section'].includes(name))push()},ontext(value){if(script!==null){if(script.length<1000000)script+=value;return}if(stack.some(n=>['script','style','nav','footer','header','form'].includes(n)))return;if(anchor)anchor.text+=value;if(/^h[1-3]$/.test(stack.at(-1)))headingText+=value;else if(text.length<3000)text+=value},onclosetag(name){if(name==='a'&&anchor){const m=anchor.href.match(/^mailto:([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})(?:\?|$)/i);if(m&&/recruit|hiring|careers|talent acquisition/i.test(heading+' '+text+' '+anchor.text))publishedContacts.push({email:m[1],evidence:text+' ['+anchor.href+']'});anchor=null}if(name==='script'&&script!==null){scripts.push(script);script=null}if(/^h[1-3]$/.test(name))heading=headingText.trim();if(['p','li','div','section'].includes(name))push();stack.pop()}},{decodeEntities:true});parser.end(html);push()
 const data=[];function walk(v,depth=0){if(++nodes>500||depth>6||!v||typeof v!=='object')return;if(Array.isArray(v)){v.slice(0,50).forEach(x=>walk(x,depth+1));return}const types=[v['@type']].flat();if(types.some(t=>['Organization','Corporation','Product','Service'].includes(t)))data.push(v);for(const x of Object.values(v))if(typeof x==='object')walk(x,depth+1)}
 for(const s of scripts)try{walk(JSON.parse(s))}catch{}
 if(/^\s*[\[{]/.test(html))try{walk(JSON.parse(html))}catch{}
 const fact=(value,evidence)=>({value:String(value).slice(0,2000),evidence:String(evidence).slice(0,3000),sourceUrl:url,status:'source_stated'})
 const org=data.find(v=>['Organization','Corporation'].includes(v['@type'])),overview=typeof org?.description==='string'?[fact(org.description,org.description)]:paragraphs.filter(p=>/about|company|who we are/i.test(p.heading)).slice(0,2).map(p=>fact(p.text,p.text))
 const products=data.filter(v=>['Product','Service'].includes(v['@type'])&&typeof v.name==='string').slice(0,12).map(v=>fact(v.name+(v.description?': '+v.description:''),v.description??v.name))
 const industry=typeof org?.industry==='string'?[fact(org.industry,org.industry)]:[]
 const engineering=paragraphs.filter(p=>/engineering|technology|platform|infrastructure/i.test(p.heading)&&/build|develop|engineer|platform/i.test(p.text)).slice(0,5).map(p=>fact(p.text,p.text))
 const stackFacts=paragraphs.filter(p=>/\b(?:we use|our (?:technology|tech) stack|built (?:with|using)|powered by)\b/i.test(p.text)&&skillsIn(p.text).length).slice(0,8).map(p=>fact(skillsIn(p.text).join(', '),p.text))
 const contacts=[...publishedContacts.map(c=>fact(c.email,c.evidence)),...paragraphs.filter(p=>/\b(?:recruit(?:ment|ing|er)?|hiring|careers|talent acquisition)\b/i.test(p.text)).flatMap(p=>[...p.text.matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi)].map(m=>fact(m[0],p.text)))].slice(0,5)
 return {overview,products,industry,engineering,technologyStack:stackFacts,recruitmentContacts:contacts,website:{url,status:'owner_confirmed_public_source'},source:{url,fetchedAt:new Date().toISOString(),kind:'confirmed_company_page'}}
}
export function jobResearchEvidence(job){
 const facts=qualificationClauses(job.description??'',{completeSource:true})
 return {companyLabel:job.company,companyIdentity:'Employer/source label; not proof of legal identity',title:job.title,responsibilities:facts.filter(f=>f.classification==='responsibility').slice(0,30),mandatory:facts.filter(f=>f.classification==='required').slice(0,60),preferred:facts.filter(f=>f.classification==='preferred').slice(0,30),applicationUrl:job.applicationUrl??null,hostedUrl:job.hostedUrl,source:{url:job.hostedUrl,kind:'stored_employer_description',jobId:job.id,jobFingerprint:job.jobhash,observedAt:new Date().toISOString()},unknowns:['Unstated employer facts, technology stack and recruitment contacts remain unknown. A role skill requirement is not evidence of a company-wide technology stack.']}
}
export function companyResearchKey(job,website){if(website){const u=publicCareerUrl(website);return researchHash(['site',u.origin,job.company])}return researchHash(['board',job.provider,job.providerregion,job.boardtoken,job.company])}
export const unknownCompany=()=>({overview:[],products:[],industry:[],engineering:[],technologyStack:[],recruitmentContacts:[],website:null,source:null,unknowns:['No confirmed official website supplied; company-wide facts remain unknown. Stored vacancy evidence is available separately.']})
