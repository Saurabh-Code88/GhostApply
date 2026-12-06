import {createGreenhouse} from './greenhouse.js'
import {createLever} from './lever.js'
import {createAshby} from './ashby.js'
import {createSmartRecruiters} from './smartrecruiters.js'
import {createCustomCareers} from './customCareers.js'
import {HttpError} from '../utils/httpError.js'

// Separate from the active v3 registry. These adapters are used only by source
// validation and the explicitly injected, gated durable coordinator.
export function createHuntProviders(options={}){
 const sourceBudget=options.maxDurationMs??60000
 if(!Number.isSafeInteger(sourceBudget)||sourceBudget<1||sourceBudget>60000)throw Error('Invalid unified source duration budget')
 const adapters={greenhouse:createGreenhouse({...options,concurrency:1}),lever:createLever(options),ashby:createAshby(options),smartrecruiters:createSmartRecruiters(options),custom:createCustomCareers(options)}
 return {
  identify(value){for(const adapter of Object.values(adapters)){const board=adapter.parseSupportedUrl(value);if(board)return board}throw new HttpError(400,'UNSUPPORTED_SOURCE','Use a supported direct ATS board URL')},
  async retrieve(source,{signal}={}){
   if(!Object.hasOwn(adapters,source.provider))throw new HttpError(400,'UNSUPPORTED_SOURCE','Unsupported provider')
   // Each adapter enforces its own budget in addition to coordinator cancellation.
   const factory={greenhouse:createGreenhouse,lever:createLever,ashby:createAshby,smartrecruiters:createSmartRecruiters,custom:createCustomCareers}[source.provider]
   const controller=new AbortController(),started=Date.now(),timer=setTimeout(()=>controller.abort(),sourceBudget)
   try{
    const adapter=factory({...options,...(source.provider!=='custom'&&options.apiRequest?{request:options.apiRequest}:{}),concurrency:1,sourceSignal:signal?AbortSignal.any([signal,controller.signal]):controller.signal})
    let [result]=await adapter.retrieve([{token:source.boardtoken??source.token,region:source.region,name:source.label??source.name??undefined,sourceurl:source.sourceurl??source.sourceUrl,verifiedEmployer:source.provenance==='legacy_configured_catalog'}])
    if(controller.signal.aborted||Date.now()-started>=sourceBudget)result={...result,status:'failed',jobs:[],error:{code:'TIMEOUT',message:'Source execution budget exceeded'},snapshot:{...result.snapshot,enumerationComplete:false,budgetFailure:'DURATION'}}
    return standardizeFetch(source,result)
   }finally{clearTimeout(timer)}
  }
 }
}
export function standardizeFetch(source,result){
 const provider=source.provider,region=source.region||'global',token=source.boardtoken??source.token
 if(!result||!['success','empty','failed'].includes(result.status)||!Array.isArray(result.jobs)||!Number.isSafeInteger(result.retrieved)||!Number.isSafeInteger(result.invalid))throw new HttpError(502,'PROVIDER_CONTRACT','Invalid provider result')
 const snapshot={enumerationComplete:false,identityComplete:false,identities:[],invalidRecords:0,duplicateIdentities:0,pages:0,bytes:0,truncated:false,storageFailure:false,...result.snapshot,lifecycleAuthoritative:false}
 if(!Array.isArray(snapshot.identities)||snapshot.identities.length>10000||snapshot.identities.some(id=>typeof id!=='string'))throw new HttpError(502,'PROVIDER_CONTRACT','Invalid provider identities')
 const seen=new Set(),jobs=[]
 for(const job of result.jobs){
  if(typeof job.providerJobId!=='string'||!job.providerJobId||typeof job.title!=='string'||typeof job.description!=='string'||typeof job.documentHash!=='string')throw new HttpError(502,'PROVIDER_CONTRACT','Invalid normalized vacancy')
  if(seen.has(job.providerJobId))continue
  seen.add(job.providerJobId)
  jobs.push({...job,source:provider,provider,region,boardIdentity:`${provider}:${region}:${token}`,boardToken:token,company:job.company??null,team:job.team??null,postedAt:job.postedAt??null,providerUpdatedAt:job.providerUpdatedAt??null,
   hostedUrl:job.hostedUrl??job.url??null,applicationUrl:job.applicationUrl??null,
   employer:job.employer??{name:job.company??null,provenance:source.provenance==='legacy_configured_catalog'?'configured_verified_catalog':job.company?'configured_label':'unknown'},
   locationMetadata:{secondary:[],country:null,workplaceType:'unknown',...job.locationMetadata,primary:job.locationMetadata?.primary||job.location||null,workplaceType:job.locationMetadata?.workplaceType==='on-site'?'onsite':job.locationMetadata?.workplaceType??'unknown'},
   providerMetadata:{...job.providerMetadata,publicationSemantics:provider==='ashby'?'last_published':provider==='greenhouse'?'first_published':'unknown'}})
 }
 return {identity:{provider,region,token,key:`${provider}:${region}:${token}`},status:result.status,jobs,snapshot,error:result.error??null,
  counts:{retrieved:result.retrieved,invalid:result.invalid,normalizedRelevant:jobs.length,duplicateIdentities:snapshot.duplicateIdentities,unlisted:snapshot.unlistedRecords??0}}
}
