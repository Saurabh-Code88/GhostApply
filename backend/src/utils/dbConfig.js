import pg from 'pg'

export function buildPoolConfig(connectionString, rejectUnauthorized = 'true') {
  if (!connectionString) throw new Error('DATABASE_URL environment variable is not set')
  try {
    // Let pg decode credentials and TLS parameters without opening a connection.
    const native = new pg.Client({ connectionString }).connectionParameters
    const url = new URL(connectionString)
    const ssl = native.ssl ? { ...native.ssl, rejectUnauthorized: rejectUnauthorized !== 'false' } : false
    if (ssl && ssl.rejectUnauthorized) delete ssl.checkServerIdentity
    // pg reparses connectionString after config.ssl. Remove only TLS options so
    // they cannot override the explicit certificate-verification policy below.
    for (const name of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
      url.searchParams.delete(name)
    }
    return { connectionString: url.toString(), ssl, connectionTimeoutMillis: 5000, max: 6, idleTimeoutMillis: 30000 }
  } catch {
    throw new Error('Invalid database connection configuration')
  }
}
