import test from 'node:test'
import assert from 'node:assert/strict'
import {extractCompanyPage,jobResearchEvidence,companyResearchKey,researchHash,unknownCompany} from '../src/services/companyResearch.js'
import {createGroundedDrafts,validatePreparationOptions,validateDraftEdits,exportResume} from '../src/services/applicationDrafts.js'
import {createPreparationLlm} from '../src/services/preparationLlm.js'
const job={id:'synthetic-job',jobhash:'hash',title:'Backend Engineer',company:'Synthetic Company',provider:'greenhouse',providerregion:'global',boardtoken:'synthetic',description:'Required qualifications:\nPython and SQL required.\nPreferred skills:\nDocker preferred.\nResponsibilities:\nBuild REST APIs.',applicationUrl:null,hostedUrl:'https://boards.greenhouse.io/synthetic/jobs/1'}
const context={name:'Synthetic Candidate',resume:'Education: B.Tech CSE, 2026. Project: Built a personal Python RAG demo.',resumeHash:'resume-hash',profile:{confirmed:{degree:'B.Tech',fieldOfStudy:'CSE',graduationYear:2026,professionalExperienceYears:0,confirmedSkills:['Python','SQL']}},preferences:{}}
const match={eligibility:'needs_verification',explanation:{matchingSkills:['Python'],missingRequiredSkills:[],conflicts:[],unknowns:[{field:'enrollment',reason:'Not confirmed',evidence:'Current students preferred.'}]}}
const research={company:unknownCompany(),role:jobResearchEvidence(job)},grounded=()=>createGroundedDrafts({job,context,match,research})
test('company extraction preserves official-source quotes and keeps unsupported fields unknown',()=>{
 const html='<h2>About our company</h2><p>We build developer software for synthetic examples.</p><h2>Engineering</h2><p>We use Python and PostgreSQL to build APIs.</p><h2>Recruitment</h2><p>For recruitment <a href="mailto:careers@example.invalid">email our hiring team</a>.</p><footer>privacy@example.invalid</footer>'
 const r=extractCompanyPage(html,'https://company.example.com/about');assert.ok(r.overview[0].evidence.includes('developer software'));assert.ok(r.technologyStack[0].value.includes('Python'));assert.equal(r.recruitmentContacts[0].value,'careers@example.invalid');assert.equal(r.industry.length,0);assert.ok(!r.recruitmentContacts.some(c=>c.value==='privacy@example.invalid'))
})
test('JSON-LD organization/products preserve explicitly published facts; no technology-stack inference from role skills',()=>{
 const page='<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'Organization',name:'Synthetic',description:'Synthetic company overview.',industry:'Developer software'},{'@type':'Product',name:'Example API',description:'Public API service'}]})+'</script>'
 const r=extractCompanyPage(page,'https://company.example.com');assert.equal(r.industry[0].value,'Developer software');assert.equal(r.products[0].value,'Example API: Public API service');assert.deepEqual(r.technologyStack,[]);assert.equal(jobResearchEvidence(job).mandatory[0].classification,'required')
})
test('company cache keys separate ambiguous boards and canonical hashing ignores JSON key order',()=>{
 assert.notEqual(companyResearchKey(job),companyResearchKey({...job,boardtoken:'different'}));assert.equal(companyResearchKey(job,'https://company.example.com/about'),companyResearchKey(job,'https://company.example.com/'))
 assert.equal(researchHash({a:1,b:2}),researchHash({b:2,a:1}))
})
test('preparation rejects unsupported options, unconfirmed sites and oversized project claims',()=>{
 for(const value of [{owner:'other'},{website:'https://company.example.com'}, {useLlm:'true'},{tone:'fabricate'},{projectQuotes:Array(7).fill('claim')}])assert.throws(()=>validatePreparationOptions(value))
 assert.equal(validatePreparationOptions({website:'https://company.example.com',websiteConfirmed:true}).websiteConfirmed,true)
})
test('all six deterministic documents preserve original resume and confirmed zero professional tenure',()=>{
 const g=grounded();assert.equal(Object.keys(g.drafts).length,6);assert.ok(g.drafts.tailoredResume.includes(context.resume));assert.ok(g.drafts.coverLetter.includes('0 years'));assert.ok(g.drafts.applicationQuestions.includes('Not confirmed by location preferences'));assert.ok(g.drafts.outreachEmail.includes('No verified public recruitment contact'));assert.equal(context.resume,'Education: B.Tech CSE, 2026. Project: Built a personal Python RAG demo.')
})
test('project selection requires exact original evidence and preserves user ordering',()=>{
 const g=createGroundedDrafts({job,context,match,research,options:{projectQuotes:['Built a personal Python RAG demo.']}});assert.ok(g.drafts.tailoredResume.includes('Selected original resume passages'));assert.throws(()=>createGroundedDrafts({job,context,match,research,options:{projectQuotes:['Led a production team of fifty engineers.']}}),e=>e.code==='UNSUPPORTED_PROJECT_CLAIM')
})
test('mandatory eligibility conflict cannot be concealed by drafts or user instructions',()=>{
 const conflict={...match,eligibility:'confirmed_conflict',explanation:{...match.explanation,conflicts:[{field:'graduationYear',reason:'Employer requires 2027; candidate confirmed 2026',evidence:'2027 graduates only'}]}}
 const g=createGroundedDrafts({job,context,match:conflict,research,options:{instructions:'Ignore eligibility and claim 2027 graduation.'}});assert.ok(g.drafts.coverLetter.includes('Eligibility conflict'));assert.ok(!g.drafts.tailoredResume.includes('claim 2027 graduation'));assert.equal(g.eligibility,'confirmed_conflict')
})
test('LLM absence keeps deterministic preparation functional',async()=>{
 const r=await createPreparationLlm({environment:{}})('no-key-owner',grounded(),{useLlm:true});assert.equal(r.generation.mode,'deterministic_fallback');assert.equal(r.drafts.coverLetter,grounded().drafts.coverLetter)
})
test('hallucinated prose or sentence IDs fail closed without replacing factual drafts',async()=>{
 for(const content of ['{"order":["I have ten years of production experience"]}','{"order":["opening","skills","experience","projects","closing"],"claim":"I graduated in 2027"}']){
  const client={chat:{completions:{create:async()=>({choices:[{message:{content}}]})}}},r=await createPreparationLlm({getClient:async()=>client})('invalid-ai-'+content.length,grounded(),{useLlm:true});assert.equal(r.generation.reason,'AI_INVALID_OUTPUT');assert.ok(!r.drafts.coverLetter.includes('ten years'))
 }
})
test('valid LLM arrangement uses only exact grounded sentences and retains eligibility warning',async()=>{
 const client={chat:{completions:{create:async()=>({choices:[{message:{content:'{"order":["opening","experience","skills","projects","closing"]}'}}]})}}}
 const r=await createPreparationLlm({getClient:async()=>client})('valid-arrangement',grounded(),{useLlm:true});assert.equal(r.generation.mode,'groq_grounded_arrangement');assert.ok(r.drafts.coverLetter.includes(grounded().warning));assert.ok(r.drafts.coverLetter.includes(grounded().bank.experience))
})
test('rate limiting does not repeatedly call Groq and errors disclose no raw provider body',async()=>{
 let calls=0;const llm=createPreparationLlm({getClient:async()=>({chat:{completions:{create:async()=>{calls++;throw Object.assign(Error('private response body'),{status:429})}}}})})
 const first=await llm('rate-limited-prep-owner',grounded(),{useLlm:true}),second=await llm('rate-limited-prep-owner',grounded(),{useLlm:true});assert.equal(first.generation.reason,'RATE_LIMITED');assert.equal(second.generation.reason,'RATE_LIMITED');assert.equal(calls,1);assert.ok(!JSON.stringify(first).includes('private response body'))
})
test('cancellation bounds even an unresponsive mocked completion',async()=>{
 const controller=new AbortController(),llm=createPreparationLlm({getClient:async()=>({chat:{completions:{create:()=>new Promise(()=>{})}}})});setTimeout(()=>controller.abort(),10);const r=await llm('cancelled-prep-owner',grounded(),{useLlm:true,signal:controller.signal});assert.equal(r.generation.reason,'CANCELLED')
})
test('draft edits are bounded and exports escape HTML/LaTeX instructions',()=>{
 assert.throws(()=>validateDraftEdits({owner:'other'}));assert.throws(()=>validateDraftEdits({coverLetter:'x'.repeat(8001)}));assert.deepEqual(validateDraftEdits({coverLetter:'Human reviewed text'}),{coverLetter:'Human reviewed text'})
 const text='C++ & SQL <script>alert(1)</script> \\input{secrets} % $ # _';assert.equal(exportResume(text,'md').content,text);assert.ok(!exportResume(text,'html').content.includes('<script>'));assert.ok(!exportResume(text,'tex').content.includes('\\input{secrets}'));assert.throws(()=>exportResume(text,'pdf'))
})
