// Facts and overlap labels are rendered by the server, never authored by Groq.
export function renderEvidence(records, intent, resume=null) {
  const matchedSkills=[],missingSkills=[],seen=new Set()
  for(const record of records)for(const skill of record.skills){
    const key=record.jobId+'|'+skill
    if(seen.has(key))continue
    seen.add(key)
    const evidence=records.filter(r=>r.jobId===record.jobId&&r.skills.includes(skill))
    const sourceIds=[...new Set(evidence.map(r=>r.sourceId))]
    const base={jobId:record.jobId,skill,sourceIds}
    if(intent.preferences.skills.includes(skill))matchedSkills.push({...base,basis:'query_relevance'})
    if(resume?.skills.includes(skill))matchedSkills.push({...base,basis:'resume_evidence'})
    // Do not infer mandatory proficiency from an alternatives list or conflict.
    const mandatory=evidence.filter(r=>r.classification==='required'&&!/\b(?:or|one of|one or more|such as|like)\b|\//i.test(r.text))
    if(resume&&!resume.skills.includes(skill)&&mandatory.length&&!evidence.some(r=>r.classification==='preferred'))missingSkills.push({...base,sourceIds:[...new Set(mandatory.map(r=>r.sourceId))]})
  }
  return {origin:'retrieval',label:'Source-backed retrieval evidence; not an AI-authored qualification summary',qualificationEvidence:records,matchedSkills,missingSkills,
    limitations:['Exact source clauses; classification is conservative and may be uncertain. Selected passages may omit qualifications.','Query relevance is not candidate proficiency. Not evidenced in a selected resume does not mean a skill is absent.']}
}

export function validateSelection(value,context){
  const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
  if(!exact(value,['recommendations'])||!Array.isArray(value.recommendations)||!value.recommendations.length||value.recommendations.length>10)return null
  const jobs=new Set()
  for(const entry of value.recommendations){
    if(!exact(entry,['jobId','evidenceIds','concernEvidenceIds'])||typeof entry.jobId!=='string'||jobs.has(entry.jobId))return null
    jobs.add(entry.jobId)
    for(const [key,min,max] of [['evidenceIds',1,12],['concernEvidenceIds',0,6]]){
      const ids=entry[key]
      if(!Array.isArray(ids)||ids.length<min||ids.length>max||new Set(ids).size!==ids.length)return null
      for(const id of ids){
        const record=context.evidence.get(id),source=record&&context.allowlist.get(record.sourceId)
        if(!record||record.session!==context.session||record.jobId!==entry.jobId||!source||source.session!==context.session||source.jobId!==entry.jobId||source.chunkId!==record.chunkId||source.documentHash!==record.documentHash)return null
      }
    }
    if(entry.concernEvidenceIds.some(id=>!entry.evidenceIds.includes(id)))return null
  }
  return value
}

export function renderSelection(selection,context,intent){
  const records=[...new Set(selection.recommendations.flatMap(r=>r.evidenceIds))].map(id=>context.evidence.get(id))
  const summary=renderEvidence(records,intent,context.resume)
  const recommendations=selection.recommendations.map(entry=>({...entry,sourceIds:[...new Set(entry.evidenceIds.map(id=>context.evidence.get(id).sourceId))]}))
  return {...summary,origin:'ai_selection',label:'AI-selected evidence; factual wording and classifications rendered by the server',answer:'AI selected '+recommendations.length+' job'+(recommendations.length===1?'':'s')+' from current retrieved evidence. Qualifications below quote each employer separately; candidate eligibility has not been established.',recommendations,
    eligibilityConcerns:[...new Set(selection.recommendations.flatMap(r=>r.concernEvidenceIds))].map(id=>context.evidence.get(id)),
    citations:[...new Set(records.map(r=>r.sourceId))],validation:{status:'accepted',mode:'evidence_selection',modelProseAccepted:false}}
}
