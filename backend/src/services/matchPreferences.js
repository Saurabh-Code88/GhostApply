import {HttpError} from '../utils/httpError.js'
export const MATCH_WEIGHTS=Object.freeze({role:25,skills:30,experience:20,semantic:15,location:10})
const lists=['targetRoles','primarySkills','secondarySkills','preferredLocations','workplaceTypes','employmentTypes','excludedCompanies','excludedRoles']
export function validateMatchPreferences(input){
 const fail=()=>{throw new HttpError(400,'INVALID_MATCH_PREFERENCES','Use bounded preference lists, known work/employment types, and valid salary/weights')}
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>![...lists,'salary','weights'].includes(k)))fail()
 const out={}
 for(const key of lists){if(input[key]===undefined)continue;const a=input[key];if(!Array.isArray(a)||a.length>30||a.some(v=>typeof v!=='string'||!v.trim()||v.length>100||/[<>\u0000-\u001f]/.test(v))||new Set(a.map(v=>v.toLowerCase().trim())).size!==a.length)fail();out[key]=a.map(v=>v.trim())}
 if(out.workplaceTypes?.some(v=>!['remote','hybrid','onsite'].includes(v))||out.employmentTypes?.some(v=>!['internship','full_time','part_time','contract'].includes(v)))fail()
 if(input.salary!==undefined&&input.salary!==null){const s=input.salary;if(typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!['minimum','maximum','currency','period'].includes(k))||!['INR','USD','EUR','GBP'].includes(s.currency)||!['year','month'].includes(s.period)||!Number.isFinite(s.minimum)||s.minimum<0||s.minimum>1e9||s.maximum!==undefined&&(!Number.isFinite(s.maximum)||s.maximum<s.minimum||s.maximum>1e9))fail();out.salary={...s}}
 if(input.weights!==undefined){const w=input.weights;if(!w||typeof w!=='object'||Object.keys(w).length!==5||Object.keys(MATCH_WEIGHTS).some(k=>!Number.isFinite(w[k])||w[k]<0||w[k]>100)||Math.abs(Object.values(w).reduce((a,b)=>a+b,0)-100)>0.001)fail();out.weights={...w}}
 return out
}
