import express from 'express'
import cors from 'cors'
import { createAuthRouter } from './routes/auth.js'
import { createJobsRouter } from './routes/jobs.js'
import { createResumesRouter } from './routes/resumes.js'
import { createRequireAuth } from './middleware/requireAuth.js'
import { securityHeaders, rateLimit } from './middleware/security.js'
import { runtimeConfig } from './config/runtime.js'
import { HttpError, errorHandler, asyncRoute } from './utils/httpError.js'
import { createResumeService } from './services/resume.js'
import { createIngestionService } from './services/ingestion.js'
import { createHybridRag } from './services/hybridRag.js'
import { createRagService } from './services/rag.js'
import { createRagRouter } from './routes/rag.js'
import { ragConfig } from './config/rag.js'
import { createLlmService } from './services/llm.js'
import { createCandidateProfileStore } from './services/candidateProfile.js'
import { fileURLToPath } from 'node:url'
import {createHuntService} from './services/hunts.js'
import {createSourcesRouter,createHuntsRouter} from './routes/hunts.js'
import {createMatchAgent} from './services/matchAgent.js'
import {createMatchesRouter} from './routes/matches.js'
import {createPreparationAgent} from './services/preparationAgent.js'
import {createPreparationRouter} from './routes/preparation.js'
import {createPreparationLlm} from './services/preparationLlm.js'
import {createWorkflowAgent} from './services/workflowAgent.js'
import {createWorkflowRouter,createExternalWorkflowRouter} from './routes/workflow.js'
import {createQueryDiscovery,publicApiRequest} from './services/queryDiscovery.js'
import {createHuntProviders} from './services/huntProviders.js'

export function createApp({ prisma, pool, getDBHealth, saveResumeEmbedding, env = process.env,
  resumeService, profile, candidateProfiles, authLimits, ingestion, fetchLimits, ragService, ragSearchService, ragLimits, indexWorker, huntService,matchService,preparationService,workflowService, allowHunts=false, uploadDirectory = fileURLToPath(new URL('../uploads/', import.meta.url)) }) {
  const config = runtimeConfig(env), app = express()
  app.disable('x-powered-by'); app.set('trust proxy', config.trustProxy)
  app.use(securityHeaders)
  app.use((req, res, next) => {
    if (req.headers.origin && !config.origins.includes(req.headers.origin)) return next(new HttpError(403, 'ORIGIN_DENIED', 'Origin is not allowed'))
    next()
  })
  app.use(cors({ origin: config.origins, credentials: false, allowedHeaders: ['Authorization', 'Content-Type'], exposedHeaders:['Retry-After'], methods: ['GET', 'POST','PUT','PATCH','DELETE'] }))
  app.use(rateLimit({ maximum: 120, windowMs: 60000 }))
  app.use(express.json({ limit: '64kb', inflate:false }))
  const requireAuth = createRequireAuth(prisma, config.secret)
  const profiles=candidateProfiles||createCandidateProfileStore(pool)
  app.get('/health', asyncRoute(async (req, res) => {
    if(config.livenessHealth)return res.json({status:'alive',checks:'liveness',database:'not_probed',vector:'not_probed'})
    const health = await getDBHealth()
    res.status(health.db === 'up' && health.vector === 'ready' ? 200 : 503).json({ ...health })
  }))
  app.use('/auth', createAuthRouter(prisma, config.secret, requireAuth, authLimits,config.registrationEnabled))
  const huntsEnabled=(allowHunts||config.multiSource)&&(!config.production||config.v4Production)
  const matchesEnabled=huntsEnabled&&env.MATCH_AGENT_ENABLED==='true'
  const matches=()=>app.locals.matchService||=(matchService||createMatchAgent({pool,config:ragConfig(env)}))
  const preparationEnabled=matchesEnabled&&env.PREPARATION_AGENT_ENABLED==='true'
  const preparation=()=>app.locals.preparationService||=(preparationService||createPreparationAgent({pool,matcher:matches(),llm:createPreparationLlm({environment:env})}))
  app.use('/api/preparation',requireAuth,createPreparationRouter(preparation,preparationEnabled))
  if(preparationEnabled&&pool)preparation().start()
  const hunts=()=>app.locals.huntService||=(huntService||createHuntService({pool,environment:env,...(huntsEnabled?{providers:createHuntProviders({apiRequest:publicApiRequest})}:{}),onPersist:()=>indexWorker?.wake(),onComplete:(owner,id)=>matchesEnabled?matches().huntCompleted(owner,id):undefined}))
  const discovery=()=>app.locals.queryDiscovery||=createQueryDiscovery({pool,onPersist:()=>indexWorker?.wake(),onComplete:(owner,id)=>matchesEnabled?matches().huntCompleted(owner,id):undefined})
  app.post('/api/discovery/search',requireAuth,rateLimit({maximum:6,windowMs:60000,key:req=>req.user.userId}),asyncRoute(async(req,res)=>{
   if(!huntsEnabled)throw new HttpError(503,'HUNT_ACTIVATION_GATED','Query discovery requires explicit operator activation')
   res.json(await discovery().search(req.user.userId,req.body))
  }))
  const workflowEnabled=preparationEnabled&&env.WORKFLOW_AGENT_ENABLED==='true'
  const workflow=()=>app.locals.workflowService||=(workflowService||createWorkflowAgent({pool,hunts:hunts(),matcher:matches(),preparation:preparation(),indexer:indexWorker,recurringEnabled:!config.production}))
  app.use('/api/workflow-trigger',createExternalWorkflowRouter(workflow,workflowEnabled))
  app.use('/api/workflow',requireAuth,createWorkflowRouter(workflow,workflowEnabled))
  if(workflowEnabled&&pool){workflow().start();indexWorker?.subscribe?.(()=>workflow().wake())}
  app.use('/api/matches',requireAuth,createMatchesRouter(matches,matchesEnabled))
  app.use('/api/sources',requireAuth,createSourcesRouter(hunts))
  app.use('/api/hunts',requireAuth,createHuntsRouter(hunts,huntsEnabled))
  if(huntsEnabled)hunts().start()
  if(matchesEnabled&&pool){indexWorker?.subscribe?.(()=>matches().wake());matches().start()}
  app.use('/api/jobs', requireAuth, createJobsRouter(prisma, { ingestion: ingestion || createIngestionService({ pool, environment: env, durableAdmission:huntsEnabled }), fetchLimits, indexWorker,multiSource:huntsEnabled }))
  let rag, hybrid
  const llm=createLlmService({environment:env})
  const search=()=>{
    try { return hybrid ||= ragSearchService || createHybridRag({pool,config:ragConfig(env),environment:env,getClient:llm.getClient,candidateProfiles:profiles}) }
    catch { throw new HttpError(503,'RAG_CONFIGURATION_INVALID','Knowledge base configuration is invalid') }
  }
  app.use('/api/rag', requireAuth, createRagRouter({ search:(...args)=>search().search(...args),ask:(...args)=>search().ask(...args),status:async userId=>{
    if(ragService)return ragService.status(userId)
    try { rag ||= createRagService({ pool, config: ragConfig(env) }) }
    catch { throw new HttpError(503, 'RAG_CONFIGURATION_INVALID', 'Knowledge base configuration is invalid') }
    const status=await rag.status(userId)
    return indexWorker ? indexWorker.status(userId,status) : status
  } },ragLimits))
  app.use('/api/resumes', requireAuth, rateLimit({ maximum: 10 }), createResumesRouter({ prisma,
    resumes: resumeService || createResumeService({ prisma, pool, saveResumeEmbedding }), profile: profile || llm.profile, candidateProfiles:profiles, uploadDirectory,onCandidateChange:owner=>matchesEnabled?matches().changed(owner):undefined }))
  app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found')))
  app.use(errorHandler)
  return app
}
