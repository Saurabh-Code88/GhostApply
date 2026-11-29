export async function connectWithRetry(pool, { attempts = 10, baseDelay = 2000,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), warn = console.warn } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await pool.connect()
    } catch {
      warn(`Database connection attempt ${attempt}/${attempts} failed`)
      if (attempt === attempts) throw new Error('Database unavailable after bounded connection retries')
      await sleep(Math.min(baseDelay * attempt, 10000))
    }
  }
}
