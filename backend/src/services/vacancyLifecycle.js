// No current provider has demonstrated absence authority. A trusted policy must
// explicitly enable it after review; adapter claims alone never suffice.
export const lifecycleAuthority=Object.freeze({greenhouse:false,lever:false,ashby:false})
export function qualifyingAbsence(snapshot,authoritative=false){
 return authoritative===true&&snapshot.enumerationComplete===true&&snapshot.identityComplete===true&&snapshot.lifecycleAuthoritative===true&&
  !snapshot.invalidRecords&&!snapshot.duplicateIdentities&&!snapshot.truncated&&!snapshot.storageFailure&&!snapshot.transportFailure&&!snapshot.budgetFailure&&!snapshot.consistencyWarnings?.length
}
export function absenceTransition(job,at,fetchId){
 if(job.lastabsencefetchid===fetchId)return null
 if(!job.firstabsentat)return {availability:'missing',absencecount:1,firstabsentat:at,lastabsentat:at,lastabsencefetchid:fetchId}
 if(new Date(at)-new Date(job.lastabsentat)<86400000)return null
 return {availability:'closed',absencecount:Math.max(2,job.absencecount+1),firstabsentat:job.firstabsentat,lastabsentat:at,lastabsencefetchid:fetchId}
}
