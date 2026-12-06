// An ontology plus optional local MiniLM similarity, not a list of employer exceptions.
export function normalizeJobTitle(value='') {
 return value.toLowerCase().replace(/\bsdet\b/g,'software development engineer in test').replace(/\bsde\b/g,'software development engineer').replace(/\bswe\b/g,'software engineer').replace(/\bsr\.?\b/g,'senior').replace(/\bjr\.?\b/g,'junior').replace(/\bfront[ -]?end\b/g,'frontend').replace(/\bback[ -]?end\b/g,'backend').replace(/\bfull[ -]?stack\b/g,'full stack').replace(/\breactjs\b/g,'react').replace(/\bnodejs\b/g,'node.js').replace(/\s+/g,' ').trim()
}
const nonDevelopment=/\b(?:data annotation|data labelling|data labeling|ai training specialist|mobile app developer|sales|gtm|marketing|recruiter|account executive|product manager|business (?:development|solutions|analyst)|artist|designer|compliance|customer (?:success|support)|technical support|support engineer|salesforce|security engineer|security researcher|apoc|embedded|firmware|hardware|fpga)\b/i
const families=[['qa',/\b(?:qa|quality assurance|sdet|test(?:ing)?|engineer in test|quality focus|automation\s*(?:&|and)\s*quality)\b/],['devops',/\b(?:devops|sre|site reliability|infrastructure|cloud engineer|ml ops|mlops)\b/],['full_stack',/\bfull stack\b/],['frontend',/\b(?:frontend|ui (?:engineer|developer)|web developer|react developer)\b/],['backend',/\b(?:backend|api developer|server[ -]side)\b/],['ai_ml',/\b(?:ai|ml|machine learning|artificial intelligence|generative ai|llm|genai)\b/],['data',/\b(?:data engineer|data scientist|analytics engineer)\b/],['software',/\b(?:software|developer|programmer|engineering intern|graduate engineer|application engineer)\b/]]
export function classifyRoleFamily(job={}) {
 const title=normalizeJobTitle(job.title), evidence=[{text:job.title??'',origin:'title'}]
 if(nonDevelopment.test(title))return {primary:'unknown',families:[],method:'role_ontology',confidence:1,evidence,reason:'Non-target specialization; incidental technology mentions do not establish a development role'}
 const primary=families.find(([,pattern])=>pattern.test(title))?.[0]??'unknown'
 const developer=['software','backend','frontend','full_stack','ai_ml'].includes(primary)
 return {primary,families:developer?[...new Set([primary,'software'])]:primary==='unknown'?[]:[primary],method:'role_ontology',confidence:primary==='unknown'?0:1,evidence}
}
export function classifyCareerLevel(job={}) {
 const title=normalizeJobTitle(job.title), evidence=[{text:job.title??'',origin:'title'}]
 let level='unknown',grade=null
 const g=title.match(/\b(?:engineer|developer)\s*[-–—]?\s*(iv|iii|ii|i|[1-5])\b/)
 if(g)grade=({i:1,ii:2,iii:3,iv:4})[g[1]]??Number(g[1])
 if(/\b(?:staff|principal|architect|manager|director|head|lead|senior)\b/.test(title))level='senior'
 else if(grade>=3)level='senior'
 else if(grade===2||/\b(?:intermediate|mid[ -]level)\b/.test(title))level='experienced'
 else if(/\bintern(?:ship)?s?\b/.test(title))level='internship'
 else if(/\b(?:fresher|graduate|entry[ -]level|trainee|apprentice)\b/.test(title))level='entry_level'
 else if(grade===1||/\b(?:junior|associate)\b/.test(title))level='junior'
 const declared=String(job.description??'').split('\n').find(line=>/^\s*(?:level|seniority|career level)\s*:/i.test(line))
 if(declared&&/\b(?:mid[ -]level|experienced|senior|staff|principal)\b/i.test(declared)){level=/mid[ -]level|experienced/i.test(declared)?'experienced':'senior';evidence.push({text:declared,origin:'employer_declared_level'})}
 return {level,grade,evidence,method:'title_scope',reason:level==='senior'||level==='experienced'?'Career scope is not fresher level; no numeric tenure inferred from title':null}
}
const prototypes={backend:'Backend software developer building APIs and server services databases Node.js Python',frontend:'Frontend software developer building web user interfaces React JavaScript HTML CSS',full_stack:'Full stack software engineer building frontend user interfaces and backend APIs',ai_ml:'AI developer building LLM applications artificial intelligence and machine learning systems',software:'Software engineer programmer developing and testing application code'}
export function createRoleClassifier(embeddings) {
 let vectors;const cache=new Map()
 return async job=>{
  const direct=classifyRoleFamily(job)
  // Clear titles stay deterministic; vague engineering titles can use local semantics.
  if(!['unknown','software'].includes(direct.primary)||nonDevelopment.test(normalizeJobTitle(job.title))||! /\b(?:engineer|developer|programmer)\b/i.test(normalizeJobTitle(job.title)))return direct
  const duties=String(job.description??'').split('\n').filter(line=>/\b(?:build|develop|implement|design|maintain|api|react|python|node\.js|frontend|backend|full.stack)\b/i.test(line)&&! /\b(?:our mission|founded|customers|funding|series [a-f])\b/i.test(line)).slice(0,4).join(' ').slice(0,400)
  const key=(job.title+'\n'+(job.department??'')+'\n'+duties).slice(0,600);if(cache.has(key))return cache.get(key)
  try{
   vectors??=(async()=>{const result=[];for(const [family,text]of Object.entries(prototypes))result.push([family,await embeddings.embed(text)]);return result})()
   const vector=await embeddings.embed(key.slice(0,600)),scores=(await vectors).map(([family,v])=>({family,similarity:v.reduce((s,x,i)=>s+x*vector[i],0)})).sort((a,b)=>b.similarity-a.similarity)
   const top=scores[0],margin=top.similarity-scores[1].similarity
   if(top.similarity>=0.48&&margin>=0.04){const result={...direct,primary:top.family,families:[...new Set([top.family,'software'])],method:'local_minilm_role_prototypes',confidence:top.similarity,evidence:direct.evidence};cache.set(key,result);return result}
  }catch{/* Ontology/unknown is truthful when local inference is unavailable. */}
  return direct
 }
}
