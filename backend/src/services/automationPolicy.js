import {HttpError} from '../utils/httpError.js'
export const trackerStatuses=['discovered','shortlisted','preparing','ready','applied','interview','assessment','offer','rejected','withdrawn']
export const defaultAutomation=()=>({frequency:'daily',timezone:'Asia/Kolkata',time:'09:00',weekday:1,sourceIds:[],maxCompanies:4,maxShortlist:3,minScore:75,autoResearch:false,autoPrepare:false,researchBudget:3,draftingBudget:2})
const invalid=()=>new HttpError(400,'INVALID_AUTOMATION','Use a valid timezone/time, enabled owned sources and bounded execution budgets')
export function automationConfig(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(defaultAutomation(),k)))throw invalid()
 const c={...defaultAutomation(),...value};try{new Intl.DateTimeFormat('en',{timeZone:c.timezone}).format()}catch{throw invalid()}
 if(!['daily','weekly'].includes(c.frequency)||typeof c.timezone!=='string'||c.timezone.length>100||!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)||!Number.isInteger(c.weekday)||c.weekday<0||c.weekday>6||!Array.isArray(c.sourceIds)||c.sourceIds.length>8||new Set(c.sourceIds).size!==c.sourceIds.length||c.sourceIds.some(x=>typeof x!=='string'||!x||x.length>100)||!Number.isInteger(c.maxCompanies)||c.maxCompanies<1||c.maxCompanies>8||!Number.isInteger(c.maxShortlist)||c.maxShortlist<1||c.maxShortlist>8||!Number.isFinite(c.minScore)||c.minScore<0||c.minScore>100||typeof c.autoResearch!=='boolean'||typeof c.autoPrepare!=='boolean'||!Number.isInteger(c.researchBudget)||c.researchBudget<0||c.researchBudget>8||!Number.isInteger(c.draftingBudget)||c.draftingBudget<0||c.draftingBudget>8||c.autoPrepare&&!c.autoResearch||c.autoResearch&&c.researchBudget<1||c.autoPrepare&&(c.draftingBudget<1||c.draftingBudget>c.researchBudget))throw invalid()
 return c
}
function localParts(date,timezone){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]))}
// Resolve a local wall time without assuming a fixed UTC offset. Nonexistent DST times are skipped.
export function nextSchedule(config,after=new Date()){
 const c=automationConfig(config),base=localParts(after,c.timezone),[hour,minute]=c.time.split(':').map(Number)
 for(let day=0;day<15;day++){
  const calendar=new Date(Date.UTC(base.year,base.month-1,base.day+day));if(c.frequency==='weekly'&&calendar.getUTCDay()!==c.weekday)continue
  const target=Date.UTC(calendar.getUTCFullYear(),calendar.getUTCMonth(),calendar.getUTCDate(),hour,minute);let instant=target
  for(let n=0;n<4;n++){const p=localParts(new Date(instant),c.timezone),wall=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);instant+=target-wall}
  const p=localParts(new Date(instant),c.timezone);if(Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute)!==target||instant<=after.getTime())continue
  return new Date(instant)
 }
 throw invalid()
}
export function autoSelectable(match,minScore){return match.eligibility==='compatible'&&!match.semanticpending&&Number.isFinite(Number(match.score))&&match.score!==null&&Number(match.score)>=minScore&&match.reviewstatus!=='dismissed'}
export function trackerPatch(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['revision','status','packageId','notes','contacts','applicationDate','interviewDate','followupDate'].includes(k))||!Number.isInteger(body.revision)||body.revision<1||body.status!==undefined&&!trackerStatuses.includes(body.status)||body.packageId!==undefined&&body.packageId!==null&&(typeof body.packageId!=='string'||body.packageId.length>100)||body.notes!==undefined&&(typeof body.notes!=='string'||body.notes.length>4000))throw new HttpError(400,'INVALID_TRACKER','Provide the current revision and bounded tracker fields')
 for(const key of ['applicationDate','interviewDate','followupDate'])if(body[key]!==undefined&&body[key]!==null&&(typeof body[key]!=='string'||!/^\d{4}-\d\d-\d\dT/.test(body[key])||!Number.isFinite(Date.parse(body[key]))))throw new HttpError(400,'INVALID_DATE','Use an ISO timestamp or null')
 if(body.contacts!==undefined&&(!Array.isArray(body.contacts)||body.contacts.length>5||body.contacts.some(c=>!c||Object.keys(c).some(k=>!['name','email','userProvided'].includes(k))||c.userProvided!==true||typeof c.name!=='string'||c.name.length>150||typeof c.email!=='string'||c.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(c.email))))throw new HttpError(400,'INVALID_CONTACT','Enter up to five user-provided recruitment contacts; no guessed identities')
 return body
}
