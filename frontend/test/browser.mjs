// Offline API fixtures only. No owner tokens, database access, or live AI calls.
import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
const require=createRequire(new URL('../../backend/package.json',import.meta.url))
let chromium
try{({chromium}=require('playwright'))}catch{throw new Error('This optional browser check needs the existing backend Playwright installation and cached Chromium. It never installs or downloads them.')}
const base=process.env.UI_TEST_URL||'http://localhost:5173'
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Use a local frontend only')
const output=resolve(process.env.UI_SCREENSHOT_DIR||'../../Session 05 Screenshots')
await mkdir(output,{recursive:true})
const load=async name=>JSON.parse(await readFile(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'))
const internships=await load('internships'),engineering=await load('engineering')
const all=[...internships.jobs,...engineering.jobs].map((j,i)=>({...j,id:j.jobId,url:j.applicationUrl,source:'greenhouse',createdAt:new Date(Date.now()-(i<2?0:86400000*3)).toISOString(),lastFetchedAt:new Date().toISOString(),postedAt:null,providerUpdatedAt:null,description:'UI fixture: recorded employer passages below; this is not a live discovery.\n\n'+j.evidence.map(c=>c.text).join('\n\n')}))
const state={empty:false,pending:false,generation:'generated',keyword:false,apiError:null,fetchError:false,uploaded:false,candidate:null,slow:false,register:false}
const calls=[],checks=[],screens=[],errors=[]
const pass=label=>{checks.push(label);console.log('PASS '+label)}
const browser=await chromium.launch({headless:true})
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'})
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname
  const api=path.startsWith('/api/')||path.startsWith('/auth/')
  if(!api){if(url.origin!==new URL(base).origin)return route.abort();return route.continue()}
  calls.push({path,method:req.method(),query:url.search,...(path.startsWith('/api/rag/')&&req.method()==='POST'?{body:req.postDataJSON()}: {})})
  const send=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'},body:JSON.stringify(data)})
  if(req.method()==='OPTIONS')return send({})
  if(path==='/auth/register'){state.register=true;return send({message:'If registration is available, you can now sign in.'},202)}
  if(path==='/auth/login')return send({token:'ui-fixture-not-a-real-token',user:{id:'u_1700000000000_fixture',name:'UI Fixture',email:'ui-fixture@example.invalid'}})
  if(path==='/auth/me')return send({user:{id:'u_1700000000000_fixture',name:'UI Fixture',email:'ui-fixture@example.invalid'}})
  if(path==='/api/sources')return send({sources:[]})
  if(path==='/api/hunts/config')return send({enabled:false})
  if(path==='/api/jobs/stats')return send({total:all.length,today:state.empty?0:2,companies:3,lastSuccessfulFetchAt:new Date().toISOString(),timezone:'Asia/Kolkata'})
  if(path==='/api/rag/status')return send({availableDocuments:5,indexedDocuments:state.pending?0:5,pendingDocuments:state.pending?5:0,staleDocuments:0,validChunks:state.pending?0:10,ready:!state.pending,...(state.auto?{automaticIndexing:true,indexingState:state.pending?'indexing':'ready',failedDocuments:0}: {})})
  if(path==='/api/jobs/fetch'){
   if(state.fetchError)return send({error:{code:'RATE_LIMITED',message:'Please wait before fetching again.'}},429)
   if(state.slow)await new Promise(r=>setTimeout(r,350))
   return send({summary:{status:'partial',partialSuccess:true,companiesAttempted:3,companiesSucceeded:2,companiesFailed:1,jobsRetrieved:5,relevantJobs:5,newJobsInserted:2,existingJobsUpdated:1,duplicatesSkipped:2,invalidRecords:0,coverage:{relevantEngineering:5,india:4,remoteIndia:0,unknownGeography:1,declaredInternships:1,indiaExperience:{internship:1,entry_level:1,junior:1,experienced:0,senior:1,unknown:0}},companies:[{company:'Example unavailable board',token:'fixture',status:'failed',relevant:0,error:{message:'Board temporarily unavailable.'}}]}})
  }
  if(path==='/api/jobs'){
   let jobs=state.empty?[]:url.searchParams.get('today')==='true'?all.slice(0,2):all
   for(const key of ['experienceLevel','roleCategory','employmentType','locationEligibility'])if(url.searchParams.get(key))jobs=jobs.filter(j=>j[key]===url.searchParams.get(key))
   for(const key of ['q','location'])if(url.searchParams.get(key))jobs=jobs.filter(j=>(key==='q'?j.title+' '+j.company+' '+j.description:j.location).toLowerCase().includes(url.searchParams.get(key).toLowerCase()))
   return send({jobs,total:jobs.length,page:1,limit:20})
  }
  if(path==='/api/resumes/candidate'){if(req.method()==='POST')state.candidate={confirmed:req.postDataJSON()};return send({profile:state.candidate})}
  if(path==='/api/resumes/candidate/suggest')return send({suggestions:{confirmedSkills:['Python','React']},confirmed:false})
  if(path==='/api/resumes')return send({resume:state.uploaded?{id:'fixture-resume',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}:null})
  if(path==='/api/resumes/upload'){state.uploaded=true;return send({resumeId:'fixture-resume',resumeSaved:true,embeddingReady:false,characters:1200})}
  if(path==='/api/resumes/embed')return send({resumeId:'fixture-resume',embeddingReady:true})
  if(['/api/rag/search','/api/rag/ask'].includes(path)){
   if(state.apiError)return send({error:{code:state.apiError,message:'Fixture: service temporarily unavailable.'}},state.apiError==='RESUME_NOT_FOUND'?404:503)
   const body=req.postDataJSON(),data=structuredClone(body.query.includes('React')?engineering:internships)
   if(state.empty){data.jobs=[];data.sources=[];data.intent.strict={employmentType:'internship',locationEligibility:'india'};data.answer='No indexed jobs satisfy these strict constraints.';data.generation={status:'not_needed'};return send(data)}
   if(body.query.includes('junior backend and full stack'))data.intent.strict={experienceLevel:'junior',roleCategories:['backend','full_stack'],minExperienceYears:0,maxExperienceYears:2}
   if(body.useResume){data.candidateSummary={enabled:true,profileState:'confirmed',ranking:'Eligibility orders a bounded relevance shortlist',lowerRanked:[]};data.jobs[0].candidateEligibility={label:'Known eligibility conflict',requirements:[{field:'graduationYear',candidateValue:2026,evidence:'2027 graduates only (synthetic UI fixture)',outcome:'conflict',reason:'Confirmed cohort differs',sourceIds:['J1-R1']},{field:'internshipAvailable',candidateValue:false,evidence:'Internship availability required (synthetic UI fixture)',outcome:'conflict',reason:'Confirmed availability differs',sourceIds:['J1-R1']},{field:'locationPreferences',candidateValue:['Bengaluru','Pune'],evidence:'Location preferences (synthetic UI fixture)',outcome:'unknown',reason:'Verify',sourceIds:['J1-R1']}],confirmedSkillMatches:[]};data.jobs[0].eligibilityEvidence=[{...data.jobs[0].evidence[0],sourceId:'J1-R1',chunkId:'fixture-eligibility',text:'Minimum eligibility criteria: 2027 graduates only (synthetic UI fixture). Internship availability required (synthetic UI fixture).'}];data.sources.push({...data.sources[0],sourceId:'J1-R1',chunkId:'fixture-eligibility'})}
   if(path.endsWith('search')||state.generation!=='generated'){data.generation={status:path.endsWith('search')?'not_requested':state.generation,retryAfterSeconds:30};data.answer='Source-backed retrieval results.'}
   if(state.keyword)data.retrieval={...data.retrieval,mode:'keyword_only',degradedReason:'EMBEDDING_UNAVAILABLE'}
   return send(data)
  }
  throw new Error('Unmocked API blocked: '+path)
 })
 const page=await context.newPage()
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto(base)
 await page.getByRole('heading',{name:'Welcome back'}).waitFor()
 const shot=async name=>{await page.screenshot({path:resolve(output,name+'.png'),fullPage:!name.includes('navigation')&&!name.includes('ask-mobile')});screens.push(name+'.png')}
 await shot('01-auth-desktop')
 await page.setViewportSize({width:390,height:844});await shot('02-auth-mobile');await page.setViewportSize({width:1440,height:1000})
 await page.getByRole('button',{name:'Show password',exact:true}).click()
 assert.equal(await page.getByLabel('Password',{exact:true}).getAttribute('type'),'text')
 await page.getByRole('button',{name:'Create an account',exact:true}).click()
 await page.getByLabel('Email address').fill('ui-fixture@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password-only')
 await page.getByRole('button',{name:'Create account',exact:true}).click()
 await page.getByRole('status').filter({hasText:'If registration'}).waitFor();assert.ok(state.register)
 pass('registration preserves generic response and password visibility works')
 await page.evaluate(()=>{const b=document.createElement('div');b.textContent='UI TEST FIXTURE · Mocked API · Recorded public sources · Not live';b.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:99999;text-align:center;background:#312e81;color:white;font:11px system-ui;padding:5px;pointer-events:none';document.body.append(b)})
 await page.getByLabel('Email address').fill('ui-fixture@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password-only');await page.getByRole('button',{name:'Sign in',exact:true}).click()
 await page.getByRole('heading',{name:/A clearer path/}).waitFor()
 await page.getByText('Ready',{exact:true}).first().waitFor()
 await shot('03-overview-desktop');pass('normal form login with isolated mocked authentication; real API never contacted')
 const accessibility=await page.evaluate(()=>{
  const root=getComputedStyle(document.documentElement),rgb=hex=>hex.trim().replace('#','').match(/../g).map(v=>parseInt(v,16)/255),lum=hex=>rgb(hex).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0),contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05)
  const colors=Object.fromEntries(['--text','--secondary','--muted','--accent','--surface','--accent-fill'].map(k=>[k,root.getPropertyValue(k).trim()]))
  return {contrast:Object.fromEntries(['--text','--secondary','--muted','--accent'].map(k=>[k,contrast(colors[k],colors['--surface'])]).concat([['primaryButton',contrast('#101022',colors['--accent-fill'])]])),font:root.fontFamily,skip:{transform:getComputedStyle(document.querySelector('.skip-link')).transform,focused:document.activeElement===document.querySelector('.skip-link')},reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches}
 })
 console.log('Accessibility '+JSON.stringify(accessibility))
 for(const ratio of Object.values(accessibility.contrast))assert.ok(ratio>=4.5)
 assert.ok(accessibility.reducedMotion);pass('essential text and button theme contrast exceeds 4.5:1; reduced-motion preference active')
 const nav=async name=>{if((await page.viewportSize()).width<=900){await page.getByRole('button',{name:'Open navigation',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name,exact:true}).click()}else await page.locator('.sidebar').getByRole('button',{name,exact:true}).click()}
 const noOverflow=async label=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label);pass(label)}
 await page.getByRole('button',{name:'Collapse sidebar',exact:true}).click();await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();pass('sidebar collapse and expand')
 await nav('Discover Jobs');await page.getByRole('heading',{name:'2 opportunities',exact:true}).waitFor()
 assert.ok(calls.some(c=>c.path==='/api/jobs'&&c.query.includes('today=true')))
 await shot('04-discover-desktop')
 await page.getByRole('button',{name:'All Jobs',exact:true}).click();await page.getByRole('heading',{name:'5 opportunities',exact:true}).waitFor()
 const before=calls.filter(c=>c.path==='/api/jobs').length
 await page.getByRole('textbox',{name:'Search jobs by title, company or keyword'}).fill('Rubrik')
 assert.equal(calls.filter(c=>c.path==='/api/jobs').length,before)
 await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('heading',{name:'2 opportunities',exact:true}).waitFor()
 await page.locator('button[aria-controls="job-filter-fields"]').click();await page.getByLabel('Experience',{exact:true}).selectOption('internship');await page.getByRole('button',{name:'Apply filters',exact:true}).click()
 await page.getByText('2 active filters',{exact:true}).waitFor();await page.getByRole('button',{name:'Clear filters',exact:true}).click();await page.getByRole('heading',{name:'5 opportunities',exact:true}).waitFor()
 pass('today/all, explicit company-text search, strict filters and clear; typing sends no requests')
 state.slow=true;await page.getByRole('button',{name:'Fetch Jobs',exact:true}).click();await page.getByRole('button',{name:'Fetching jobs…',exact:true}).waitFor();await page.getByText('Jobs fetched with some interruptions',{exact:true}).waitFor();state.slow=false
 pass('mocked fetching and partial-board failure preserve job browsing')
 await page.getByText(/Explicit India locations: 4 India-based/).waitFor();await page.getByText(/Junior roles may require prior experience/).waitFor();pass('fetch coverage separates India eligibility, experience buckets and unknown geography')
 state.fetchError=true;await page.getByRole('button',{name:'Fetch Jobs',exact:true}).click();await page.getByText('Discovery rate limit reached',{exact:true}).waitFor();state.fetchError=false
 pass('discovery rate limit shown without automatic retry')
 await nav('Ask AI');await shot('05-ask-empty-desktop')
 const count=()=>calls.filter(c=>['/api/rag/search','/api/rag/ask'].includes(c.path)).length
 await page.getByRole('button',{name:'Find software engineering internships in India.',exact:true}).click();assert.equal(count(),0)
 assert.equal(await page.getByRole('checkbox',{name:'Personalize with my resume'}).isChecked(),false)
 await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText('Retrieval results',{exact:true}).waitFor();assert.equal(calls.filter(c=>c.path==='/api/rag/ask').length,0)
 pass('suggestions do not submit; Search uses only search endpoint; personalization defaults off')
 await page.getByRole('button',{name:'Ask AI',exact:true}).last().click();await page.getByText('Evidence selection verified',{exact:true}).waitFor()
 assert.equal(await page.locator('.ai-job-card').count(),2)
 await shot('06-ask-results-desktop')
 await page.getByRole('link',{name:/Read supporting source/}).first().click();assert.equal(await page.locator('.source-passage[open]').count(),1)
 assert.ok(await page.locator('.source-passage[open]').evaluate(e=>e===document.activeElement))
 pass('recorded accepted evidence is grouped per job; citation opens and focuses original passage')
 await page.getByRole('checkbox',{name:'Personalize with my resume'}).check();await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText('Retrieval results',{exact:true}).waitFor();assert.equal(calls.filter(c=>c.path==='/api/rag/search').at(-1).body.useResume,true)
 await page.getByRole('heading',{name:'Known eligibility conflict',exact:true}).waitFor();pass('personalized conflicts show confirmed candidate facts and supporting source links')
 await page.getByText('Conflict — Internship availability',{exact:true}).waitFor();assert.ok((await page.getByText(/Confirmed: No\./).count())>0);await page.getByText(/Confirmed: Bengaluru, Pune\./).waitFor();await page.locator('.qualification-group').getByRole('link',{name:/Read supporting source/}).first().click();assert.equal(await page.locator('#source-J1-R1').getAttribute('open'),'');pass('eligibility labels and values are readable and independent requirement citations open original passages')
 await page.getByRole('checkbox',{name:'Personalize with my resume'}).uncheck();pass('explicit resume opt-in is serialized without exposing resume content')
 await page.locator('#rag-question').fill('Find junior backend and full stack developer jobs requiring 0-2 years of experience.');await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText('Roles (any of): Backend OR Full stack',{exact:true}).waitFor();await page.getByText('Minimum employer years: 0',{exact:true}).waitFor();await page.getByText('Maximum employer years: 2',{exact:true}).waitFor();pass('all alternative roles and both numeric range bounds are visible in applied constraints');await page.locator('#rag-question').fill('Find software engineering internships in India.')
 for(const [status,title] of [['unavailable','AI is unavailable right now'],['rate_limited','AI rate limit reached'],['invalid_output','AI selection could not be verified'],['source_changed','Sources changed during your request']]){state.generation=status;await page.getByRole('button',{name:'Ask AI',exact:true}).last().click();await page.getByText(title,{exact:true}).waitFor();assert.equal(await page.locator('.ai-job-card').count(),2);pass(status+' retains real retrieval cards')}
 await shot('07-provider-fallback-desktop')
 state.keyword=true;await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText('Keyword search is available',{exact:true}).waitFor();state.keyword=false;pass('embedding unavailable retains labelled keyword results')
 state.empty=true;await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText('No suitable indexed jobs found',{exact:true}).waitFor();state.empty=false;pass('strict empty search displays no substituted jobs')
 for(const [code,title] of [['RAG_BUSY','Another search is in progress'],['RESUME_NOT_FOUND','Add a resume or turn off personalization']]){state.apiError=code;await page.getByRole('button',{name:'Search jobs',exact:true}).click();await page.getByText(title,{exact:true}).waitFor();pass(code+' is actionable')};state.apiError=null;state.generation='generated'
 await nav('My Resume');await page.getByText('No resume added yet',{exact:true}).waitFor();await shot('08-resume-desktop')
 await page.getByLabel('Choose PDF resume').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nSynthetic fixture, never sent to a real backend.')})
 await page.getByRole('button',{name:'Save resume text',exact:true}).click();await page.getByText('A resume is saved',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Prepare local embedding',exact:true}).count(),0)
 pass('resume mocked upload reflects server confirmation; unused legacy embedding action is absent')
  await page.getByRole('button',{name:'Suggest skills from saved resume',exact:true}).click();await page.getByText('Suggested skill mentions only. Correct them, then save to confirm. Nothing has been saved.',{exact:true}).waitFor();assert.equal(state.candidate,null)
  await page.getByLabel('Graduation year',{exact:true}).fill('2026');await page.getByRole('button',{name:'Save confirmed profile',exact:true}).click();await page.getByText('Confirmed candidate profile saved. Blank fields remain unknown.',{exact:true}).waitFor();assert.equal(state.candidate.confirmed.graduationYear,2026);assert.deepEqual(state.candidate.confirmed.confirmedSkills,['Python','React']);assert.ok(!calls.some(c=>c.path==='/api/resumes/embed'));pass('candidate suggestions remain unconfirmed until explicit save; profile fields can be corrected')
 await page.setViewportSize({width:390,height:844});await nav('Discover Jobs');await page.getByRole('heading',{name:'2 opportunities',exact:true}).waitFor();await noOverflow('390px discovery has no horizontal overflow');await shot('09-discover-mobile')
 await page.locator('.job-card').first().click();await page.getByRole('button',{name:/Back to/}).waitFor();await noOverflow('390px job detail has no horizontal overflow');await shot('10-job-detail-mobile');await page.keyboard.press('Escape');assert.ok(await page.locator('.job-card').first().evaluate(e=>e===document.activeElement));pass('mobile detail Escape restores card focus')
 await nav('Ask AI');await page.getByLabel('What would you like to find?').fill('Find React and TypeScript jobs.');await page.getByRole('button',{name:'Ask AI',exact:true}).last().click();await page.getByText('Evidence selection verified',{exact:true}).waitFor();await noOverflow('390px Ask evidence has no horizontal overflow');await shot('11-ask-mobile')
 await page.getByRole('button',{name:'Open navigation',exact:true}).click();await shot('12-navigation-mobile');for(let i=0;i<10;i++){await page.keyboard.press('Tab');assert.ok(await page.getByRole('dialog').evaluate(e=>e.contains(document.activeElement)))}await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog').isVisible(),false);assert.ok(await page.getByRole('button',{name:'Open navigation',exact:true}).evaluate(e=>e===document.activeElement));pass('native mobile drawer traps Tab, closes on Escape and restores menu focus')
 await page.setViewportSize({width:320,height:740});await noOverflow('320px Ask evidence has no horizontal overflow');await nav('My Resume');await noOverflow('320px resume has no horizontal overflow');await nav('Overview');await noOverflow('320px overview has no horizontal overflow')
 await page.setViewportSize({width:1440,height:1000});state.empty=true;await nav('Discover Jobs');await page.getByText('No discoveries for today yet',{exact:true}).waitFor();await shot('13-empty-today-desktop')
 assert.equal(await page.locator('.job-list-pane').getByRole('button',{name:'Fetch Jobs',exact:true}).count(),1)
 await page.getByRole('button',{name:'View All Jobs',exact:true}).click();assert.equal(await page.getByRole('button',{name:'All Jobs',exact:true}).getAttribute('aria-pressed'),'true')
 state.empty=false;pass('empty daily discovery distinguishes fetch date from posting date and offers direct View All Jobs / Fetch Jobs actions')
 state.pending=true;await nav('Overview');await page.getByRole('button',{name:'Refresh workspace status',exact:true}).click();await nav('Ask AI');await page.getByText('Your jobs are not indexed yet',{exact:true}).waitFor();await page.getByLabel('What would you like to find?').fill('Find jobs');assert.equal(await page.getByRole('button',{name:'Search jobs',exact:true}).isDisabled(),true);pass('pending indexing is explicit and cannot masquerade as AI-ready')
 await page.clock.install()
 state.auto=true;state.pending=true;await nav('Overview');await page.getByRole('button',{name:'Refresh workspace status',exact:true}).click()
 await page.getByText('Indexing',{exact:true}).waitFor()
 const statusReads=()=>calls.filter(c=>c.path==='/api/rag/status').length
 let initialReads=statusReads();await page.clock.runFor(5100)
 for(let i=0;i<40&&statusReads()===initialReads;i++)await new Promise(r=>setTimeout(r,10))
 assert.ok(statusReads()>initialReads);pass('active automatic indexing polls status at a bounded interval')
 state.pending=false;await page.clock.runFor(5100);await page.getByText('Ready',{exact:true}).first().waitFor()
 initialReads=statusReads();await page.clock.runFor(20000);assert.equal(statusReads(),initialReads);pass('status polling stops when indexing becomes ready; no automatic generation')
 state.pending=true;await page.getByRole('button',{name:'Refresh workspace status',exact:true}).click();await page.getByText('Indexing',{exact:true}).waitFor()
 await nav('My Resume');await page.getByText('A resume is saved',{exact:true}).waitFor();await new Promise(r=>setTimeout(r,50))
 initialReads=statusReads();await page.clock.runFor(20000);assert.equal(statusReads(),initialReads);pass('leaving indexing workspaces clears polling timers')
 await nav('Overview');await page.getByText('Indexing',{exact:true}).waitFor()
 await page.locator('.sidebar').getByLabel('Account menu').click();await page.locator('.sidebar').getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('heading',{name:'Welcome back'}).waitFor()
 initialReads=statusReads();await page.clock.runFor(20000);assert.equal(statusReads(),initialReads);pass('account sign-out returns to authentication and unmount clears active polling')
 await page.getByLabel('Email address').focus();await page.keyboard.press('Tab');assert.ok(await page.getByLabel('Password',{exact:true}).evaluate(e=>e===document.activeElement));assert.ok(await page.getByLabel('Password',{exact:true}).evaluate(e=>getComputedStyle(e).outlineStyle!=='none'));pass('authentication keyboard order follows labelled controls with visible focus')
 assert.deepEqual(errors,[]);pass('no uncaught browser errors')
 const report={mode:'Offline mocked API. No live provider, owner authentication, uploads or fetching.',checks:checks.length,passed:checks,screenshots:screens,accessibility,mockedRequests:calls.length,liveProviderCalls:0,browserErrors:errors}
 await writeFile(resolve(output,'validation.json'),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report,null,2));await context.close()
}finally{await browser.close()}
