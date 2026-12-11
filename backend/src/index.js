import { pathToFileURL } from 'node:url'
import { createApp } from './app.js'
import { runtimeConfig } from './config/runtime.js'
import { createAutomaticIndexer } from './services/automaticIndex.js'
import { ragConfig } from './config/rag.js'
import {assertProductionSchema,startupDiagnostic} from './config/startup.js'

export async function startServer({ env = process.env, loadDatabase = () => import('./db/client.js'),host='0.0.0.0',warmModel=async()=>{const {generateEmbedding}=await import('./utils/embeddings.js');await generateEmbedding.getLocalPipeline({localOnly:true})} } = {}) {
  const config = runtimeConfig(env)
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required')
  const database = await loadDatabase()
  let indexWorker
  try {
    await database.initDB()
    if(config.production){
      await (database.assertProductionSchema||assertProductionSchema)(database.default)
      const health=await database.getDBHealth()
      if(health.db!=='up'||health.vector!=='ready')throw Object.assign(new Error('Schema not ready'),{code:'MIGRATIONS_NOT_READY'})
      // Warm the ORM before listening/background inference competes for a tiny CPU quota.
      await database.prisma.$connect()
      // Cold transformer/tokenizer initialization blocks the JS thread at tiny
      // CPU quotas. Finish it before admitting serving-phase health requests.
      // Bundled local assets only; failure stays a startup failure, not healthy.
      if(config.v4Production)await warmModel()
    }
    indexWorker=createAutomaticIndexer({pool:database.default,config:ragConfig(env),onDemand:config.onDemandIndexing})
    const app = createApp({ ...database, pool: database.default, env, indexWorker })
    const server = await new Promise((resolve, reject) => {
      const http = app.listen(config.port, host, () => resolve(http))
      http.once('error', reject)
    })
    const close = async () => {
      await app.locals.workflowService?.close()
      await app.locals.huntService?.close()
      await app.locals.preparationService?.close()
      await app.locals.matchService?.close()
      await Promise.all([indexWorker.close(),new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))])
      await Promise.all([database.prisma.$disconnect(), database.default.end()])
    }
    server.requestTimeout=120000
    server.headersTimeout=15000
    server.keepAliveTimeout=5000
    indexWorker.start()
    return { server, close }
  } catch (error) {
    await indexWorker?.close()
    await Promise.allSettled([database.prisma.$disconnect(), database.default.end()])
    throw error
  }
}
export function runServer({loadEnvironment=true}={}) {
  // Runtime configuration is loaded only for the executable entry point, never
  // as an import side effect in offline tests or basic service modules.
  Promise.resolve(loadEnvironment?import('dotenv/config'):null).then(() => startServer()).then(({ close }) => {
    console.log('GhostApply v3 backend listening')
    let closing = false
    const stop = () => { if (!closing) { closing = true; const deadline=setTimeout(()=>process.exit(1),45000);deadline.unref();close().then(() => {clearTimeout(deadline);process.exitCode = 0 }).catch(() => {clearTimeout(deadline);process.exitCode = 1 }) } }
    process.once('SIGINT', stop); process.once('SIGTERM', stop)
  }).catch(error => { console.error(startupDiagnostic(error)); process.exitCode = 1 })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)runServer()
