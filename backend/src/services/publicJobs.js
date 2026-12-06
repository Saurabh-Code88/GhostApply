import {createHash} from 'node:crypto'
import {htmlToText,classifyExperience,classifyLocation} from '../utils/jobDocument.js'
import {reviewRole} from './jobEligibility.js'
import {publicCareerUrl} from './careerTransport.js'
import {decodeHTML} from 'entities'
export function normalizePublicJob(raw,source){
 const text=(v,max=200000)=>{if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max)throw Error('INVALID_RECORD');const decoded=decodeHTML(v);return /<\/?(?:p|div|section|ul|li|br|a|strong|h[1-6]|span|script|style|iframe|svg|img|b|i|code|pre)\b/i.test(decoded)?htmlToText(v):decoded.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim()}
 const title=text(raw.title,1000),description=text(raw.description),company=text(raw.company??source.name??source.label,200)||null
 if(!title||!description||typeof raw.id!=='string'||!raw.id||raw.id.length>200)throw Error('INVALID_RECORD')
 const evidenceUrl=value=>{publicCareerUrl(value);return new URL(value).href}
 const hostedUrl=evidenceUrl(raw.hostedUrl),applicationUrl=raw.applicationUrl?evidenceUrl(raw.applicationUrl):null
 let location=text(raw.location,1000)
 if(/^(?:in|india)$/i.test(raw.country??'')&&!/\bindia\b/i.test(location))location=[location,'India'].filter(Boolean).join(', ')
 const department=text(raw.department,1000),employment=String(raw.employmentType??'').toLowerCase().replace(/[_ -]/g,'')
 const employmentType=/intern/.test(employment)||/\bintern(?:ship)?\b/i.test(title)?'internship':/fulltime|permanent/.test(employment)?'full_time':/parttime/.test(employment)?'part_time':/contract/.test(employment)?'contract':/tempor/.test(employment)?'temporary':'unknown'
 const roleCategory=reviewRole({title,department}),experienceLevel=classifyExperience(title,description)
 let locationEligibility=classifyLocation(location,description)
 const workplaceType=['remote','hybrid','onsite'].includes(raw.workplaceType)?raw.workplaceType:'unknown'
 if(workplaceType==='remote'&&locationEligibility==='india')locationEligibility='india_remote'
 if(workplaceType!=='remote'&&workplaceType!=='unknown'&&locationEligibility==='india_remote')locationEligibility='india'
 const doc={title,company,description,location,department,employmentType,roleCategory,experienceLevel,locationEligibility}
 const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)&&Number.isFinite(Date.parse(value))?new Date(value):null
 return {...doc,source:source.provider,provider:source.provider,providerJobId:raw.id,boardToken:source.token??source.boardtoken,region:'global',url:hostedUrl,hostedUrl,applicationUrl,postedAt:date(raw.postedAt),providerUpdatedAt:null,team:raw.team??null,
  employer:{name:company,provenance:raw.company?'employer_supplied':'configured_label'},locationMetadata:{primary:location||null,country:raw.country??null,secondary:[],workplaceType},providerMetadata:{adapterVersion:1,publicationSemantics:raw.postedAt?'provider_publication':'unknown'},
  documentHash:createHash('sha256').update(JSON.stringify(doc)).digest('hex'),relevant:roleCategory!=='unknown'&&locationEligibility!=='other'}
}
export function emptySnapshot(){return {enumerationComplete:false,identityComplete:true,lifecycleAuthoritative:false,identities:[],invalidRecords:0,duplicateIdentities:0,pages:0,bytes:0,truncated:false,storageFailure:false,consistencyWarnings:[]}}
