import {ragConfig} from './rag.js'
import {greenhouseBoards} from './greenhouse.js'
export function runtimeConfig(env = process.env) {
 try{return validate(env)}catch{throw Object.assign(new Error('Invalid runtime configuration: review NODE_ENV, DATABASE_URL, JWT_SECRET, FRONTEND_URL, TRUST_PROXY, REGISTRATION_ENABLED and RAG/Greenhouse settings'),{code:'CONFIGURATION_INVALID'})}
}
function validate(env) {
  if(env.RAG_IDLE_MODE&&!['poll','on_demand'].includes(env.RAG_IDLE_MODE))throw new Error('Invalid RAG_IDLE_MODE')
  if(env.HEALTHCHECK_MODE&&!['readiness','liveness'].includes(env.HEALTHCHECK_MODE))throw new Error('Invalid HEALTHCHECK_MODE')
  if(env.NODE_ENV&&!['development','test','production'].includes(env.NODE_ENV))throw new Error('Invalid NODE_ENV')
  const production=env.NODE_ENV==='production'
  if(env.V4_PRODUCTION_ENABLED!==undefined&&!['true','false'].includes(env.V4_PRODUCTION_ENABLED))throw Error('Invalid v4 activation')
  const v4Production=production&&env.V4_PRODUCTION_ENABLED==='true'
  if(v4Production&&env.MULTISOURCE_HUNTS_ENABLED!=='true')throw Error('Explicit hunt activation required')
  if(env.MULTISOURCE_HUNTS_ENABLED!==undefined&&!['true','false'].includes(env.MULTISOURCE_HUNTS_ENABLED))throw Error('Invalid multi-source setting')
  const multiSource=env.MULTISOURCE_HUNTS_ENABLED==='true'
  if(multiSource&&!v4Production){const db=new URL(env.DATABASE_URL);if(production||!['localhost','127.0.0.1','[::1]'].includes(db.hostname)||db.pathname==='/ghostapply'||db.port==='5433')throw Error('Multi-source development requires an isolated loopback database')}
  if (typeof env.JWT_SECRET !== 'string' || Buffer.byteLength(env.JWT_SECRET) < 32 || /change-me|replace-me|your-secret/i.test(env.JWT_SECRET)) {
    throw new Error('JWT_SECRET must contain at least 32 bytes of strong random secret material')
  }
  const port = env.PORT === undefined ? 3001 : Number(env.PORT)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid port')
  const trustProxy = Number(env.TRUST_PROXY || 0)
  if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 2) throw new Error('TRUST_PROXY must be 0, 1 or 2 trusted hops')
  const origins = (env.FRONTEND_URL || 'http://localhost:5173').split(',').map(value => value.trim())
  if(env.REGISTRATION_ENABLED!==undefined&&!['true','false'].includes(env.REGISTRATION_ENABLED))throw new Error('Invalid REGISTRATION_ENABLED')
  if(production){
    if(!env.FRONTEND_URL)throw new Error('FRONTEND_URL is required')
    if(new Set(env.JWT_SECRET).size<12||/example|offline|test.secret|development/i.test(env.JWT_SECRET))throw new Error('Insecure JWT_SECRET')
    const database=new URL(env.DATABASE_URL)
    if(database.hostname.endsWith('.neon.tech')&&database.hostname.includes('-pooler.'))throw new Error('Neon requires a direct session-affine endpoint')
    if(!['postgres:','postgresql:'].includes(database.protocol)||!database.hostname||!database.username||!database.password||database.pathname==='/')throw new Error('Invalid DATABASE_URL')
    if(env.DB_SSL_REJECT_UNAUTHORIZED==='false')throw new Error('TLS verification required')
    const local=['postgres','localhost','127.0.0.1','[::1]'].includes(database.hostname)
    const privatePlaintext=local&&env.DB_ALLOW_INSECURE_LOCAL==='true'&&!database.searchParams.has('sslmode')
    if(!privatePlaintext&&(database.searchParams.get('sslmode')!=='require'||database.searchParams.get('sslaccept')!=='strict'))throw new Error('DATABASE_URL requires sslmode=require and sslaccept=strict')
    const connections=Number(database.searchParams.get('connection_limit'))
    if(!Number.isInteger(connections)||connections<1||connections>4)throw new Error('Set Prisma connection_limit=1-4')
    if(!['1','2','3','4','5','6','7','8','9','10'].includes(database.searchParams.get('pool_timeout')))throw new Error('Set bounded Prisma pool_timeout')
    if(env.EMBEDDING_PROVIDER&&env.EMBEDDING_PROVIDER!=='local')throw new Error('Production requires local embeddings')
    if(env.RAG_EMBEDDING_CONCURRENCY&&env.RAG_EMBEDDING_CONCURRENCY!=='1')throw new Error('Production inference concurrency must be one')
    ragConfig(env);greenhouseBoards(env)
  }
  for (const origin of origins) {
    const url = new URL(origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password) throw new Error('FRONTEND_URL must contain exact HTTP(S) origins')
    if (env.NODE_ENV === 'production' && url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Production FRONTEND_URL must use HTTPS')
  }
  return { secret: env.JWT_SECRET, multiSource, v4Production, port, trustProxy, origins, production, onDemandIndexing:env.RAG_IDLE_MODE==='on_demand', livenessHealth:env.HEALTHCHECK_MODE==='liveness', registrationEnabled:env.REGISTRATION_ENABLED===undefined?!production:env.REGISTRATION_ENABLED==='true' }
}
