import test from 'node:test'
import assert from 'node:assert/strict'
import {runtimeConfig} from '../src/config/runtime.js'
import {understandQuery} from '../src/services/queryIntent.js'
import {retrievalOptions} from '../src/services/rag.js'
import {reviewEligibility,eligible} from '../src/services/jobEligibility.js'
import {standardizeFetch} from '../src/services/huntProviders.js'
import {createHuntService} from '../src/services/hunts.js'
const env={NODE_ENV:'test',JWT_SECRET:'offline-validation-secret-at-least-32-bytes',DATABASE_URL:'postgresql://postgres@127.0.0.1:55444/isolated_validation',MULTISOURCE_HUNTS_ENABLED:'true'}
test('multi-source activation requires explicit isolated local configuration and rejects production/user database',()=>{
 assert.equal(runtimeConfig(env).multiSource,true)
 assert.equal(runtimeConfig({...env,MULTISOURCE_HUNTS_ENABLED:'false'}).multiSource,false)
 for(const patch of [{NODE_ENV:'production'},{DATABASE_URL:'postgresql://postgres@127.0.0.1:5433/isolated_validation'},{DATABASE_URL:'postgresql://postgres@127.0.0.1:55444/ghostapply'},{DATABASE_URL:'postgresql://postgres@remote.invalid/db'},{MULTISOURCE_HUNTS_ENABLED:'yes'}])assert.throws(()=>runtimeConfig({...env,...patch}),e=>e.code==='CONFIGURATION_INVALID')
})
test('provider/source/workplace filters are validated consistently before retrieval',()=>{
 const filters={provider:'lever',companySourceId:'owned-source',workplaceType:'hybrid',employmentType:'full_time',experienceLevel:'unknown'}
 assert.deepEqual(understandQuery({query:'Python',filters}).strict,filters)
 assert.deepEqual(retrievalOptions('Python',{filters}).filters,filters)
 for(const filters of [{provider:'unsupported'},{workplaceType:'maybe'},{companySourceId:42},{companySourceId:'x'.repeat(101)}]){
  assert.throws(()=>understandQuery({query:'Python',filters}),e=>e.code==='INVALID_QUERY')
  assert.throws(()=>retrievalOptions('Python',{filters}),e=>e.code==='INVALID_QUERY')
 }
})
test('owner-resolved company intent never treats a technology mention as an employer claim',()=>{
 const companies=[{name:'My Company'},{name:'Docker'}]
 assert.equal(understandQuery({query:'Python at My Company'},companies).strict.company,'My Company')
 assert.equal(understandQuery({query:'Python using Docker'},companies).strict.company,undefined)
 assert.equal(understandQuery({query:'Python not at My Company'},companies).strict.company,undefined)
})
test('structured hybrid/onsite metadata overrides broad remote wording without inventing India eligibility',()=>{
 const job={provider:'ashby',title:'Backend Engineer',description:'No experience required.',location:'Remote, India',locationEligibility:'india',experienceLevel:'entry_level',workplaceType:'hybrid'}
 assert.equal(reviewEligibility(job).remote,false);assert.equal(reviewEligibility(job).geography,'india')
 assert.equal(eligible(job,{remote:true}),false)
 assert.equal(reviewEligibility({...job,workplaceType:'remote',location:'Worldwide',locationEligibility:'unknown'}).geography,'unknown')
 assert.equal(eligible({...job,experienceLevel:'unknown',title:'Engineer',description:'Experience unspecified.'},{maxExperienceYears:0}),false)
})
test('unified workplace spelling does not recompute native provider document hashes',()=>{
 const job={providerJobId:'posting',title:'Backend Engineer',description:'C++',documentHash:'unchanged',locationMetadata:{workplaceType:'on-site'}}
 const result=standardizeFetch({provider:'ashby',region:'global',token:'fixture'},{status:'success',retrieved:1,invalid:0,jobs:[job],snapshot:{identities:['posting']}})
 assert.equal(result.jobs[0].locationMetadata.workplaceType,'onsite');assert.equal(result.jobs[0].documentHash,'unchanged');assert.equal(result.snapshot.lifecycleAuthoritative,false)
})
test('durable persistence wakes the existing indexer for inserted/changed documents only',async()=>{
 let active=true,wakes=0
 const store={active:async()=>active?{id:'run'}:null,claim:async()=>({id:'run',deadline:Date.now()+10000}),pending:async()=>[{sourceid:'s'}],begin:async()=>({}),save:async(_l,_f,j)=>j.outcome,completeSource:async()=>{},finish:async()=>{active=false}}
 const service=createHuntService({store,providers:{retrieve:async()=>({status:'success',jobs:[{outcome:'inserted'},{outcome:'updated'},{outcome:'duplicate'}]})},onPersist:()=>wakes++})
 service.start();await service.drain();await service.close();assert.equal(wakes,2)
})
