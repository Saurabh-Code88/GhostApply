import { pathToFileURL } from 'node:url'
import { createApp } from './app.js'
import { runtimeConfig } from './config/runtime.js'
import { createAutomaticIndexer } from './services/automaticIndex.js'
import { ragConfig } from './config/rag.js'

export async function startServer({ env = process.env, loadDatabase = () => import('./db/client.js') } = {}) {
  const config = runtimeConfig(env)
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required')
  const database = await loadDatabase()
  let indexWorker
  try {
    await database.initDB()
    indexWorker=createAutomaticIndexer({pool:database.default,config:ragConfig(env)})
    const app = createApp({ ...database, pool: database.default, env, indexWorker })
    const server = await new Promise((resolve, reject) => {
      const http = app.listen(config.port, '0.0.0.0', () => resolve(http))
      http.once('error', reject)
    })
    const close = async () => {
      await Promise.all([indexWorker.close(),new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))])
      await Promise.all([database.prisma.$disconnect(), database.default.end()])
    }
    indexWorker.start()
    return { server, close }
  } catch (error) {
    await indexWorker?.close()
    await Promise.allSettled([database.prisma.$disconnect(), database.default.end()])
    throw error
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Runtime configuration is loaded only for the executable entry point, never
  // as an import side effect in offline tests or basic service modules.
  import('dotenv/config').then(() => startServer()).then(({ close }) => {
    console.log('GhostApply v3 backend listening')
    let closing = false
    const stop = () => { if (!closing) { closing = true; close().then(() => { process.exitCode = 0 }).catch(() => { process.exitCode = 1 }) } }
    process.once('SIGINT', stop); process.once('SIGTERM', stop)
  }).catch(() => { console.error('Startup failed: check database availability and required configuration'); process.exitCode = 1 })
}
