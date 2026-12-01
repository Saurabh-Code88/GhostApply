import {HttpError} from '../utils/httpError.js'
import {requireUserId} from '../utils/tenant.js'
const keys=['graduationYear','degree','fieldOfStudy','cgpa','professionalExperienceYears','internshipExperienceMonths','locationPreferences','onsiteAvailable','internshipAvailable','confirmedSkills']
export function validateCandidateProfile(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k)))throw new HttpError(400,'INVALID_CANDIDATE_PROFILE','Use supported optional confirmed fields')
 const out={}
 for(const [key,value] of Object.entries(input)){
  if(value===null||value==='')continue
  let valid=true
  if(['degree','fieldOfStudy'].includes(key))valid=typeof value==='string'&&value.trim().length>0&&value.length<=120
  if(key==='graduationYear')valid=Number.isInteger(value)&&value>=1950&&value<=2100
  if(['professionalExperienceYears','internshipExperienceMonths'].includes(key))valid=Number.isFinite(value)&&value>=0&&value<=(key==='professionalExperienceYears'?60:120)
  if(['onsiteAvailable','internshipAvailable'].includes(key))valid=typeof value==='boolean'
  if(['locationPreferences','confirmedSkills'].includes(key))valid=Array.isArray(value)&&value.length<=30&&value.every(s=>typeof s==='string'&&s.trim().length>0&&s.length<=100)&&new Set(value.map(s=>s.toLowerCase().trim())).size===value.length
  if(key==='cgpa')valid=value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===2&&Number.isFinite(value.value)&&Number.isFinite(value.scale)&&value.scale>0&&value.scale<=100&&value.value>=0&&value.value<=value.scale
  if(!valid)throw new HttpError(400,'INVALID_CANDIDATE_PROFILE','Invalid '+key)
  out[key]=typeof value==='string'?value.trim():value
 }
 return out
}
export function createCandidateProfileStore(pool){
 async function query(text,values){try{return await pool.query(text,values)}catch(error){if(error.code==='42P01')throw new HttpError(503,'CANDIDATE_PROFILE_NOT_ACTIVATED','Candidate profiles require the separately approved database migration');throw new HttpError(503,'CANDIDATE_PROFILE_UNAVAILABLE','Candidate profile storage is unavailable')}}
 return {
  async get(owner){const row=(await query('SELECT confirmed,updatedat AS "updatedAt" FROM candidate_profiles WHERE userid=$1',[requireUserId(owner)])).rows[0];return row?{...row,confirmed:validateCandidateProfile(row.confirmed)}:null},
  async save(owner,fields){const confirmed=validateCandidateProfile(fields);const row=(await query('INSERT INTO candidate_profiles(userid,confirmed,updatedat) VALUES($1,$2::jsonb,clock_timestamp()) ON CONFLICT(userid) DO UPDATE SET confirmed=excluded.confirmed,updatedat=excluded.updatedat RETURNING confirmed,updatedat AS "updatedAt"',[requireUserId(owner),JSON.stringify(confirmed)])).rows[0];return row}
 }
}
