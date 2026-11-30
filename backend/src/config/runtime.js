export function runtimeConfig(env = process.env) {
  if (typeof env.JWT_SECRET !== 'string' || Buffer.byteLength(env.JWT_SECRET) < 32 || /change-me|replace-me|your-secret/i.test(env.JWT_SECRET)) {
    throw new Error('JWT_SECRET must contain at least 32 bytes of strong random secret material')
  }
  const port = env.PORT === undefined ? 3001 : Number(env.PORT)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid port')
  const trustProxy = Number(env.TRUST_PROXY || 0)
  if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 2) throw new Error('TRUST_PROXY must be 0, 1 or 2 trusted hops')
  const origins = (env.FRONTEND_URL || 'http://localhost:5173').split(',').map(value => value.trim())
  for (const origin of origins) {
    const url = new URL(origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password) throw new Error('FRONTEND_URL must contain exact HTTP(S) origins')
    if (env.NODE_ENV === 'production' && url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Production FRONTEND_URL must use HTTPS')
  }
  return { secret: env.JWT_SECRET, port, trustProxy, origins, production: env.NODE_ENV === 'production' }
}
