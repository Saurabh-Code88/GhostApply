import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {understandQuery} from '../src/services/queryIntent.js'
import {eligible,reviewEligibility,reviewRoles,assessConstraints} from '../src/services/jobEligibility.js'
import {createHybridRag} from '../src/services/hybridRag.js'
import {createHybridStore} from '../src/db/hybrid.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
const {jobs:fixtures}=JSON.parse(await readFile(new URL('./fixtures/relevance01g1a.json',import.meta.url),'utf8'))
const jobs=fixtures.map(j=>({company:'Synthetic',provider:'lever',region:'global',companySourceId:'owned-source',locationEligibility:'india',documentHash:'hash-'+j.jobId,...j}))
const byId=id=>jobs.find(j=>j.jobId===id),intent=query=>understandQuery({query}),matches=query=>jobs.filter(j=>eligible(j,intent(query).strict)).map(j=>j.jobId)

test('all zero-experience query forms impose zero employer minimum; plural is not relaxed',()=>{
 for(const words of ['Fresher','Freshers','Fresh graduate','Recent graduate','Entry level','Entry-level','No experience','Zero years of experience','zero professional experience']){
  const {strict}=intent(words+' backend jobs in India')
  assert.equal(strict.experienceLevel,'entry_level',words);assert.equal(strict.maxExperienceYears,0,words)
  assert.equal(eligible(byId('manager'),strict),false);assert.equal(eligible(byId('two-years'),strict),false)
  assert.equal(eligible(byId('unknown-years'),strict),false);assert.equal(eligible(byId('india-remote'),strict),true)
 }
})
test('junior zero-to-two is distinct from confirmed zero-experience; unknown years remain uncertain',()=>{
 const {strict}=intent('Junior backend jobs requiring zero to two years of experience')
 assert.equal(strict.minExperienceYears,0);assert.equal(strict.maxExperienceYears,2)
 assert.equal(eligible(byId('two-years'),strict),true);assert.equal(eligible(byId('manager'),strict),false)
 assert.equal(assessConstraints(byId('unknown-years'),strict).status,'uncertain')
 assert.equal(eligible({...byId('unknown-years'),title:'Fresh Graduate Backend Engineer'},intent('freshers backend').strict),false)
 assert.equal(assessConstraints({...byId('unknown-years'),title:'Entry-Level Backend Engineer'}, {experienceLevel:'entry_level'}).status,'uncertain')
})
test('independent geography and workplace survive compound remote and WFH wording',()=>{
 for(const query of ['Remote software jobs in India','Work-from-home backend jobs for Indian candidates','Remote jobs accepting applicants from India']){
  const {strict}=intent(query);assert.equal(strict.remote,true);assert.equal(strict.workplaceType,'remote');assert.equal(strict.locationEligibility,'india_remote')
  assert.equal(eligible(byId('india-remote'),strict),true,query)
  for(const id of ['onsite','worldwide','two-years','workplace-conflict','geo-conflict'])assert.equal(eligible(byId(id),strict),false,query+' '+id)
 }
})
test('hybrid and onsite city queries use explicit evidence and city aliases',()=>{
 assert.ok(intent('Hybrid developer roles in Bengaluru').strict.roleCategories.includes('backend'))
 assert.ok(matches('Hybrid developer jobs in Bengaluru').includes('two-years'))
 assert.ok(!matches('Hybrid developer jobs in Bengaluru').includes('onsite'))
 assert.deepEqual(matches('Onsite software roles in Noida'),['onsite'])
 assert.equal(eligible(byId('full-stack-intern'),{location:'Bengaluru',workplaceType:'hybrid'}),true)
})
test('structured India-remote survives review while worldwide and conflicting evidence stay uncertain',()=>{
 const j=byId('india-remote'),before=JSON.stringify(j),review=reviewEligibility(j)
 assert.equal(review.geography,'india_remote');assert.equal(review.remote,true);assert.equal(JSON.stringify(j),before)
 assert.equal(reviewEligibility(byId('worldwide')).geography,'unknown')
 assert.equal(reviewEligibility(byId('workplace-conflict')).workplaceConflict,true)
 assert.equal(reviewEligibility(byId('geo-conflict')).geographicConflict,true)
})
test('AI/ML/GenAI/LLM/RAG roles need direct role evidence; unrelated internships and business AI are excluded',()=>{
 assert.deepEqual(matches('AI engineering internships'),['ai-intern'])
 assert.deepEqual(matches('Full-stack internships'),['full-stack-intern'])
 for(const title of ['AI Engineer','Machine Learning Engineer','Generative AI Developer','LLM Engineer','RAG Developer'])assert.ok(reviewRoles({title}).includes('ai_ml'),title)
 assert.ok(reviewRoles(byId('llm-engineer')).includes('backend'));assert.ok(reviewRoles(byId('llm-engineer')).includes('ai_ml'))
 assert.equal(eligible(byId('sales-ai'),{roleCategory:'ai_ml'}),false)
 assert.equal(eligible(byId('qa-intern'),{roleCategory:'ai_ml'}),false)
 assert.deepEqual(reviewRoles({title:'SDE (Automation & Quality Focus)'}),['qa'])
 assert.ok(intent('Remote software jobs in India').strict.roleCategories.includes('software'))
})
test('explicit filters override corresponding inferred constraints without being overwritten',()=>{
 const {strict}=understandQuery({query:'freshers remote software in India',filters:{experienceLevel:'senior',workplaceType:'onsite',roleCategory:'qa'}})
 assert.equal(strict.maxExperienceYears,undefined);assert.equal(strict.remote,undefined);assert.equal(strict.workplaceType,'onsite');assert.equal(strict.locationEligibility,'india');assert.equal(strict.roleCategory,'qa');assert.equal(strict.roleCategories,undefined)
 assert.equal(understandQuery({query:'remote India',filters:{remote:false}}).strict.workplaceType,undefined)
})
for(const mode of ['hybrid','keyword_only'])test(mode+' and personalized/ask paths cannot admit conflicting candidates or fallback outside constraints',async()=>{
 const seen=[],chunk=j=>({chunkId:'c-'+j.jobId,jobId:j.jobId,documentHash:j.documentHash,text:j.description,sectionLabel:'Requirements',similarity:0.9,processingVersion:'version'})
 const store={eligibleJobs:async()=>jobs,candidates:async(_o,eligible)=>{seen.push(eligible.map(j=>j.jobId));return {vector:mode==='hybrid'?jobs.map(chunk):[],keyword:jobs.map(chunk)}},verify:async(_o,refs)=>refs.map(c=>({...c,applicationUrl:null})),resume:async()=>({id:'synthetic',content:'Python REST projects',updatedAt:'2026-01-01'}),resumeCurrent:async()=>true}
 const service=createHybridRag({store,gate:async work=>work(),embeddings:{embed:async()=>{if(mode==='keyword_only')throw Error('model unavailable');return [1,...Array(383).fill(0)]}},candidateProfiles:{get:async()=>({confirmed:{graduationYear:2026,professionalExperienceYears:0}})},generator:async()=>({status:'unavailable',reason:'NO_NETWORK'})})
 for(const useResume of [false,true])for(const action of ['search','ask']){
  const result=await service[action]('synthetic-owner',{query:'Fresher remote backend jobs in India',useResume,limit:10})
  assert.ok(result.jobs.length>0);assert.ok(result.jobs.every(j=>['india-remote','llm-engineer'].includes(j.jobId)));assert.equal(result.retrieval.mode,mode)
  assert.ok(result.constraintSummary.excluded>0)
 }
 assert.ok(seen.every(ids=>ids.every(id=>['india-remote','llm-engineer'].includes(id))))
 const empty=await service.ask('synthetic-owner',{query:'AI internships',filters:{location:'Noida'}});assert.equal(empty.jobs.length,0);assert.equal(empty.generation.status,'not_needed')
})
test('SQL identity fences remain fixed and derived evidence filters are not prematurely pruned by stale metadata',async()=>{
 let query
 const client={query:async input=>{if(typeof input==='object')query=input;return {rows:[]}},release(){}}
 await createHybridStore({connect:async()=>client},{processingVersion:'v',model:'m'}).eligibleJobs('synthetic-owner',{provider:'lever',companySourceId:'owned-source',roleCategory:'ai_ml',workplaceType:'remote',location:'Bengaluru'})
 assert.ok(query.text.includes('j.userid=$1'));assert.ok(query.text.includes('j.source=$4'));assert.ok(query.text.includes('j.companysourceid=$5'));assert.deepEqual(query.values,['synthetic-owner','v','m','lever','owned-source'])
 assert.ok(!query.text.includes('j.rolecategory=$'));assert.ok(query.text.includes('LIMIT 1001'))
})

test('personalized unconstrained search exposes structured/text location conflict without confirming eligibility',async()=>{
 const j=byId('workplace-conflict'),c={chunkId:'conflict-passage',jobId:j.jobId,documentHash:j.documentHash,text:j.description,sectionLabel:'Requirements',processingVersion:'version',similarity:0.8}
 const store={eligibleJobs:async()=>[j],candidates:async()=>({vector:[c],keyword:[c]}),verify:async(_o,refs)=>refs,resume:async()=>null}
 const service=createHybridRag({store,gate:async work=>work(),embeddings:{embed:async()=>[1,...Array(383).fill(0)]},candidateProfiles:{get:async()=>({confirmed:{professionalExperienceYears:0}})}})
 const result=await service.search('synthetic-owner',{query:'Python',useResume:true})
 assert.equal(result.jobs.length,1);assert.equal(result.jobs[0].candidateEligibility.locationConflict.workplace,true)
 assert.notEqual(result.jobs[0].candidateEligibility.status,'no_known_conflicts')
 assert.equal(result.jobs[0].candidateEligibility.locationConflict.evidence.structuredWorkplace,'remote')
})

test('structured Jobs filters use evidence before pagination and preserve owner/provider fences',async t=>{
 const owner='synthetic-owner',secret='offline-relevance-structured-test-secret-32-bytes',queries=[]
 const prisma={user:{findUnique:async()=>({id:owner})},job:{findMany:async q=>{queries.push(q);return jobs.map(j=>({...j,id:j.jobId,source:j.provider,providerMetadata:{...j.providerMetadata,location:{...j.providerMetadata?.location,workplaceType:j.workplaceType??j.providerMetadata?.location?.workplaceType}}}))},count:async()=>assert.fail('Derived totals must follow shared review')}}
 const app=createApp({prisma,env:{JWT_SECRET:secret},getDBHealth:async()=>({db:'up',vector:'ready'})})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}))
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/jobs?provider=lever&employmentType=internship&roleCategory=ai_ml&limit=1',{headers:{Authorization:'Bearer '+accessToken(owner,secret)}})
 assert.equal(response.status,200);const result=await response.json();assert.equal(result.total,1);assert.equal(result.jobs[0].id,'ai-intern')
 assert.equal(queries[0].where.userId,owner);assert.equal(queries[0].where.source,'lever');assert.equal(queries[0].where.roleCategory,undefined);assert.equal(queries[0].take,1001)
})
