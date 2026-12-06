import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {createMatchAgent} from '../src/services/matchAgent.js'
import {createMatchStore} from '../src/db/matches.js'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
import {createAutomaticIndexer} from '../src/services/automaticIndex.js'
import {createRagService} from '../src/services/rag.js'
import {createHuntProviders} from '../src/services/huntProviders.js'
import {createHuntService} from '../src/services/hunts.js'
import {createCandidateProfileStore} from '../src/services/candidateProfile.js'
import {ragConfig} from '../src/config/rag.js'
import {createApp} from '../src/app.js'
import {accessToken} from '../src/services/auth.js'
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),require=createRequire(import.meta.url)
export async function validateMatchFlow({pool,report,check,databaseUrl}){
 const config=ragConfig(),native=createRagEmbeddings({config,lowPriority:true}),store=createMatchStore(pool,config),account=JSON.parse(await readFile(new URL('../.cache/sprint01-demo-account.json',import.meta.url),'utf8'))
 const owner=(await pool.query('SELECT id FROM users WHERE email=$1',[account.email])).rows[0].id,secret='sprint02-synthetic-disposable-auth-secret-32'
 let resumeCalls=0,jobEmbeddingCalls=0,fixtureRevision=1,agent,worker,hunts,server,vite,browser,prisma
 const embeddings={...native,embed:async text=>{resumeCalls++;return native.embed(text)},embedBatch:async texts=>{jobEmbeddingCalls+=texts.length;return native.embedBatch(texts)}}
 const fingerprint=async()=>createHash('sha256').update(JSON.stringify((await pool.query("SELECT j.id,j.documenthash,j.status,j.applicationurl,c.id cid,c.embedding::text vector,c.documenthash chash FROM jobs j LEFT JOIN job_document_chunks c ON c.jobid=j.id WHERE j.userid=$1 ORDER BY j.id,c.id",[owner])).rows)).digest('hex')
 const snapshot=await fingerprint()
 try{
  const facts={graduationYear:2026,degree:'B.Tech',fieldOfStudy:'Computer Science and Engineering',professionalExperienceYears:0,confirmedSkills:['JavaScript','TypeScript','React','Node.js','Express','Python','SQL','MongoDB','Basic AI and RAG development']}
  await createCandidateProfileStore(pool).save(owner,facts)
  agent=createMatchAgent({pool,config,embeddings,logger:{warn(){}}})
  await agent.preferences(owner,{targetRoles:['Software Engineer','Backend Engineer','Full Stack Developer','AI Engineer'],primarySkills:['JavaScript','TypeScript','Node.js','React'],secondarySkills:['Python','SQL','MongoDB','Express'],preferredLocations:['India'],workplaceTypes:['remote','hybrid','onsite'],employmentTypes:['internship','full_time']})
  await agent.drain()
  const replay=await agent.list(owner),version=replay.contextVersion,rows=(await pool.query('SELECT m.score,m.eligibility,m.explanation,j.title,j.company,j.source provider FROM job_matches m JOIN jobs j ON j.id=m.jobid WHERE m.userid=$1 AND m.contextversion=$2 ORDER BY m.score DESC NULLS LAST',[owner,version])).rows
  assert.equal(rows.length,60);assert.ok(rows.every(r=>r.score!==null));assert.equal(jobEmbeddingCalls,0);assert.equal(resumeCalls,1)
  const counts={};for(const r of rows)counts[r.eligibility]=(counts[r.eligibility]??0)+1
  report.replay={historical:true,jobs:rows.length,eligibility:counts,strong:rows.filter(r=>r.explanation.strong).length,representative:rows.slice(0,8).map(r=>({title:r.title,company:r.company,provider:r.provider,score:Number(r.score),eligibility:r.eligibility,matchingSkills:r.explanation.matchingSkills,missingRequiredSkills:r.explanation.missingRequiredSkills,reasons:r.explanation.conflicts.slice(0,2).map(c=>({field:c.field,reason:c.reason,evidence:c.evidence?.slice(0,500)}))})),conflicts:rows.filter(r=>r.eligibility==='confirmed_conflict').slice(0,5).map(r=>({title:r.title,company:r.company,score:Number(r.score),reasons:r.explanation.conflicts.slice(0,2).map(c=>({field:c.field,reason:c.reason,evidence:c.evidence?.slice(0,500)}))})),resumeEmbeddingCalls:resumeCalls,jobEmbeddingCalls}
  assert.equal(await fingerprint(),snapshot)
  check('Historical 60-job replay uses real MiniLM once for the resume, existing job vectors, eligibility-first explanations and zero job re-embedding')
  const noOp=await agent.enqueue(owner);await agent.drain();assert.equal(noOp.selected,0);assert.equal(resumeCalls,1);assert.equal((await pool.query('SELECT count(*)::int n FROM job_matches WHERE userid=$1',[owner])).rows[0].n,60)
  check('Unchanged matching is idempotent: no duplicate records, no repeated resume inference and original document/vector/history fingerprint preserved')
  await pool.query("INSERT INTO users(id,email,password,createdat,updatedat) VALUES('match-other','match-other@example.invalid','synthetic',now(),now())")
  assert.equal((await agent.list('match-other')).total,0)
  await assert.rejects(agent.review('match-other',replay.matches[0].id,'saved'),e=>e.status===404)
  await assert.rejects(pool.query("INSERT INTO job_matches(id,userid,jobid,contextversion,resumehash,jobhash,algorithm,eligibility,explanation) VALUES('invalid-owner','match-other',$1,'v','r','j','a','compatible','{}')",[replay.matches[0].jobId]),e=>e.code==='23503')
  check('Owner-scoped list/review authorization and composite database foreign keys reject cross-owner matches')
  // Cancellation and process interruption are tested without racing a running worker.
  const current=await agent.context(owner),cancelled=await store.enqueue(owner,current,'cancel_fixture');await agent.cancel(owner,cancelled.id);assert.equal((await agent.run(owner,cancelled.id)).status,'cancelled')
  const recovery=await store.enqueue(owner,current,'recovery_fixture');await pool.query("UPDATE match_runs SET status='running',leasetoken='abandoned',leaseuntil=now()-interval '1 second' WHERE id=$1",[recovery.id]);agent.wake();await agent.drain();assert.equal((await agent.run(owner,recovery.id)).status,'succeeded')
  const blocker=await pool.connect();try{await blocker.query("SELECT pg_advisory_lock(hashtext('match-agent'),1)");const blocked=await store.enqueue(owner,current,'concurrency_fixture');agent.wake();await agent.drain();assert.equal((await agent.run(owner,blocked.id)).status,'queued');await blocker.query("SELECT pg_advisory_unlock(hashtext('match-agent'),1)");agent.wake();await agent.drain();assert.equal((await agent.run(owner,blocked.id)).status,'succeeded')}finally{blocker.release()}
  check('Durable cancellation, expired execution-lease recovery and global advisory locking behave correctly')
  prisma=new PrismaClient({datasources:{db:{url:databaseUrl}}})
  worker=createAutomaticIndexer({pool,config,embeddings,onDemand:true,logger:{log(){},warn(){}}})
  const providers=createHuntProviders({request:async url=>{assert.equal(new URL(url).hostname,'boards-api.greenhouse.io');return Response.json({jobs:[{id:92001,title:'Backend Engineer',content:'<h2>Required qualifications</h2><p>Bachelor degree required.</p><p>No professional experience required.</p><p>Python and SQL required.</p>'+(fixtureRevision>1?'<h2>Preferred skills</h2><p>PostgreSQL preferred.</p>':''),location:{name:'Bengaluru, India'},absolute_url:'https://boards.greenhouse.io/sprint02fixture/jobs/92001'}]})}})
  hunts=createHuntService({pool,providers,environment:{NODE_ENV:'test'},onPersist:()=>worker.wake(),onComplete:(id,run)=>agent.huntCompleted(id,run)})
  const app=createApp({prisma,pool,indexWorker:worker,huntService:hunts,matchService:agent,env:{NODE_ENV:'test',JWT_SECRET:secret,DATABASE_URL:databaseUrl,MULTISOURCE_HUNTS_ENABLED:'true',MATCH_AGENT_ENABLED:'true',FRONTEND_URL:'http://127.0.0.1:5192'},getDBHealth:async()=>({db:'up',vector:'ready'})})
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port,token=accessToken(owner,secret)
  const api=async(path,method='GET',body,t=token)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+t,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
  const source=await api('/api/sources','POST',{url:'https://boards.greenhouse.io/sprint02fixture',label:'Sprint 2 Fixture'});assert.equal(source.status,201)
  const hunt=await api('/api/hunts','POST',{sourceIds:[source.data.source.id],requestKey:'sprint02-automatic-handoff'});assert.equal(hunt.status,202);await hunts.drain();for(let n=0;n<100&&(await hunts.get(owner,hunt.data.id)).status==='queued';n++)await sleep(20);await hunts.drain();await agent.drain()
  assert.equal((await hunts.get(owner,hunt.data.id)).status,'succeeded');assert.equal((await agent.run(owner)).status,'waiting_index')
  const pending=(await pool.query("SELECT score,semanticpending FROM job_matches m JOIN jobs j ON j.id=m.jobid WHERE j.providerjobid='92001' AND m.userid=$1",[owner])).rows[0];assert.equal(pending.score,null);assert.equal(pending.semanticpending,true)
  worker.start();worker.wake()
  for(let n=0;n<600;n++){if((await agent.run(owner)).status==='succeeded')break;await sleep(50)}
  assert.equal((await agent.run(owner)).status,'succeeded');assert.ok((await agent.list(owner)).matches.some(m=>m.title==='Backend Engineer'))
  check('Actual hunt completion queues automatic matching; current indexing event resumes pending semantic scores without an extra search or idle scheduler')
  assert.equal((await api('/api/matches/runs/'+(await agent.run(owner)).id,'GET',undefined,accessToken('match-other',secret))).status,404)
  assert.equal((await api('/api/matches?userid=match-other')).status,400)
  assert.equal((await fetch(base+'/api/matches')).status,401)
  const manual=await api('/api/matches/runs','POST',{});assert.equal(manual.status,202);await agent.drain()
  check('Authenticated Match API preserves ownership, rejects filter/owner overrides and returns durable HTTP 202 runs')
  const {createServer}=await import('../../frontend/node_modules/vite/dist/node/index.js'),{default:react}=await import('../../frontend/node_modules/@vitejs/plugin-react/dist/index.js')
  vite=await createServer({configFile:false,envFile:false,root:fileURLToPath(new URL('../../frontend/',import.meta.url)),plugins:[react()],server:{host:'127.0.0.1',port:5192,strictPort:true,proxy:{'/api':base,'/auth':base}}});await vite.listen()
  const {chromium}=require('playwright');browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[]
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());page.on('pageerror',e=>errors.push(e.message))
  const shots=new URL('../../docs/screenshots/sprint02/',import.meta.url);await mkdir(shots,{recursive:true});report.screenshots=[]
  const shot=async name=>{await page.screenshot({path:fileURLToPath(new URL(name+'.png',shots)),fullPage:true});report.screenshots.push('screenshots/sprint02/'+name+'.png')}
  await page.goto('http://127.0.0.1:5192');await page.getByLabel('Email address').fill(account.email);await page.getByLabel('Password',{exact:true}).fill(account.password);await page.getByRole('button',{name:'Sign in',exact:true}).click()
  const nav=name=>page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name,exact:true}).click()
  await nav('Matches');await page.getByRole('heading',{name:'Decide where to apply today.'}).waitFor();await page.getByRole('region',{name:'Match breakdown'}).waitFor();await shot('01-ranked-matches')
  await page.getByText('Candidate job preferences',{exact:true}).click();await page.getByLabel('Target roles (comma separated)').fill('Software Engineer, Backend Engineer, Full Stack Developer, AI Engineer');await page.getByLabel('I confirm these skills and preferences; missing facts remain unknown.').check();await page.getByRole('button',{name:'Save matching preferences',exact:true}).click();await agent.drain();await shot('02-preferences')
  await page.getByRole('button',{name:'Save to shortlist',exact:true}).click();await page.getByLabel('Show matches').selectOption('saved');await page.getByRole('region',{name:'Match breakdown'}).waitFor();await shot('03-saved-shortlist')
  const original=page.getByRole('link',{name:'Original application',exact:true});assert.ok((await original.getAttribute('href')).startsWith('https://'))
  await page.getByLabel('Show matches').selectOption('confirmed_conflict');await page.getByRole('region',{name:'Match breakdown'}).waitFor();await shot('04-conflict-evidence')
  await page.setViewportSize({width:390,height:844});await shot('05-mobile-matches');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  await page.setViewportSize({width:1440,height:1000});await nav('My Resume')
  const beforeResumeCalls=resumeCalls,resumePage=await context.newPage();await resumePage.setContent('<h1>Synthetic 2026 B.Tech CSE graduate</h1><p>Zero professional experience. JavaScript TypeScript React Node.js Express Python SQL MongoDB REST APIs.</p><p>Academic AI and RAG development project. Updated synthetic resume for match version validation.</p>');const pdf=await resumePage.pdf();await resumePage.close();await page.getByLabel('Choose PDF resume').setInputFiles({name:'synthetic-sprint02.pdf',mimeType:'application/pdf',buffer:pdf});await page.getByRole('button',{name:'Replace resume text',exact:true}).click();await page.getByText('Resume text saved',{exact:true}).waitFor();await agent.drain();assert.equal(resumeCalls,beforeResumeCalls+1)
  const newVersion=(await agent.list(owner)).contextVersion;assert.notEqual(newVersion,version)
  await nav('Matches');await page.getByRole('region',{name:'Match breakdown'}).waitFor();await shot('06-rematched-resume')
  // Complete the requested browser sequence after the actual PDF replacement:
  // preferences -> hunt -> automatic rematch -> review -> original evidence.
  await page.getByText('Candidate job preferences',{exact:true}).click();await page.getByLabel('I confirm these skills and preferences; missing facts remain unknown.').check();await page.getByRole('button',{name:'Save matching preferences',exact:true}).click();await agent.drain()
  fixtureRevision=2;await nav('Discover Jobs');await page.getByLabel('Select Sprint 2 Fixture',{exact:true}).check();await page.getByRole('button',{name:'Start hunt (1/8)',exact:true}).click();await page.getByRole('region',{name:'Hunt progress'}).waitFor();await shot('07-browser-hunt')
  const browserHunt=await page.evaluate(()=>sessionStorage.getItem('ga_active_hunt'))
  const indexedState=createRagService({pool,config,embeddings})
  for(let n=0;n<600;n++){const h=await hunts.get(owner,browserHunt),m=await agent.run(owner);if(h.status==='succeeded'&&m.status==='succeeded'&&(await indexedState.status(owner)).ready&&(await agent.list(owner)).total===61)break;await sleep(50)}
  await agent.drain();assert.equal((await hunts.get(owner,browserHunt)).status,'succeeded');assert.equal((await agent.run(owner)).status,'succeeded')
  await nav('Matches');await page.getByRole('region',{name:'Match breakdown'}).waitFor();await page.getByRole('button',{name:'Mark reviewed',exact:true}).click();await page.getByRole('link',{name:'Original application',exact:true}).waitFor();await shot('08-post-hunt-matches')
  assert.deepEqual(errors,[]);report.browser={passed:true,errors:[],mobileOverflow:false,normalFormLogin:true,resumeRegeneration:true,originalLinkVerified:true}
  check('Real browser completes Resume -> Preferences -> Hunt -> automatic rematch -> ranked shortlist -> review -> original application evidence, including responsive layout')
  report.embeddingReuse={resumeEmbeddingCalls:resumeCalls,newFixtureJobChunks:jobEmbeddingCalls,existingJobReembeddingCalls:0};report.currentMatches=(await agent.list(owner)).total
  await prisma.$disconnect()
 }finally{
  await browser?.close();await vite?.close();await hunts?.close();await worker?.close();await agent?.close();if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});await prisma?.$disconnect()
 }
}
