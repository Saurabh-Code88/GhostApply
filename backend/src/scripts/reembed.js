import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { classifyEmbeddingError, reportEmbeddingError } from '../utils/embeddingErrors.js'

export const REEMBED_VERSION = 'Xenova/all-MiniLM-L6-v2:q8:mean:normalized:chars4000:v1'
const usage = 'Usage: node src/scripts/reembed.js <userId> [--force] OR --all [--force]'
export function validUserId(value) {
  return typeof value === 'string' && (/^c[a-z0-9]{24}$/.test(value) ||
    /^u_[0-9]{10,16}_[a-z0-9]{4,12}$/.test(value) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ||
    /^[1-9][0-9]*$/.test(value))
}

export function parseArgs(args) {
  const force = args.includes('--force')
  const all = args.includes('--all')
  if (new Set(args).size !== args.length) throw new Error(usage)
  const ids = args.filter(arg => !['--all', '--force'].includes(arg))
  if ((all && ids.length) || (!all && (ids.length !== 1 || !validUserId(ids[0])))) throw new Error(usage)
  return { all, force, userId: all ? null : ids[0] }
}

export function rowText(table, row) {
  return table === 'resumes' ? row.content :
    [row.title, row.company, row.location, row.salary, row.description].filter(Boolean).join(' ')
}

function fingerprint(text) {
  return createHash('sha256').update(REEMBED_VERSION).update(text.replace(/\s+/g, ' ').trim().slice(0, 4000)).digest('hex')
}

export async function runReembed({ pool, generate, options, checkpoint = {}, saveCheckpoint = async () => {}, batchSize = 10, logger = console }) {
  if (!options?.all && !validUserId(options?.userId)) throw new Error(usage)
  if (options.all && options.userId != null) throw new Error(usage)
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 50) throw new Error('Batch size must be 1 to 50')
  const counts = { updated: 0, skipped: 0, failed: 0 }
  for (const table of ['resumes', 'jobs']) {
    let cursor = ''
    const fields = table === 'resumes' ? 'content' : 'title, company, location, salary, description'
    while (true) {
      // Table and columns come only from the fixed list above; user input is parameterized.
      const { rows } = await pool.query(
        `SELECT id, userid, updatedat, ${fields}, embedding IS NOT NULL AS has_embedding
         FROM ${table} WHERE ($1::text IS NULL OR userid = $1) AND id > $2 ORDER BY id LIMIT $3`,
        [options.all ? null : options.userId, cursor, batchSize])
      if (!rows.length) break
      for (const row of rows) {
        const key = `${table}:${row.id}`
        const text = rowText(table, row)
        const hash = fingerprint(text)
        if (!options.force && row.has_embedding && checkpoint[key] === hash) {
          counts.skipped++
          continue
        }
        try {
          const vector = await generate(text)
          const result = await pool.query(
            `UPDATE ${table} SET embedding = $1::vector WHERE id = $2 AND userid = $3 AND updatedat = $4`,
            [JSON.stringify(vector), row.id, row.userid, row.updatedat])
          if (result.rowCount !== 1) throw new Error('Row changed while embedding')
        } catch (error) {
          reportEmbeddingError(classifyEmbeddingError(error, 'storage_failed'), line => logger.warn(line))
          counts.failed++
          continue
        }
        // Only checkpoint after the guarded update succeeds. Checkpoint failures stop
        // the run; rerunning may repeat a safe embedding write but never skips it.
        checkpoint[key] = hash
        await saveCheckpoint(checkpoint)
        counts.updated++
      }
      cursor = rows[rows.length - 1].id
      logger.log(`Re-embed ${table}: updated=${counts.updated} skipped=${counts.skipped} failed=${counts.failed}`)
      if (rows.length < batchSize) break
    }
  }
  return counts
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.all) console.warn('WARNING: --all explicitly selected; re-embedding every user')
  // Executed only by the explicit CLI, never when imported by offline tests.
  await import('dotenv/config')
  const [{ default: pg }, { buildPoolConfig }, { createEmbeddingGenerator }] = await Promise.all([
    import('pg'), import('../utils/dbConfig.js'), import('../utils/embeddings.js'),
  ])
  const generate = createEmbeddingGenerator({ environment: { ...process.env, EMBEDDING_PROVIDER: 'local' } })
  const stateDir = fileURLToPath(new URL('../../.cache/reembed/', import.meta.url))
  await mkdir(stateDir, { recursive: true })
  const stateFile = path.join(stateDir, `${options.all ? 'all' : options.userId}.json`)
  let checkpoint = {}
  if (!options.force) {
    try {
      const saved = JSON.parse(await readFile(stateFile, 'utf8'))
      if (saved.version === REEMBED_VERSION && saved.rows && typeof saved.rows === 'object') checkpoint = saved.rows
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Cannot read re-embedding checkpoint; inspect it or use --force to restart')
    }
  }
  const pool = new pg.Pool(buildPoolConfig(process.env.DATABASE_URL, process.env.DB_SSL_REJECT_UNAUTHORIZED))
  try {
    console.log('Re-embedding with local quantized MiniLM; run only one instance for this scope at a time')
    const result = await runReembed({ pool, generate, options, checkpoint,
      saveCheckpoint: async rows => {
        await writeFile(`${stateFile}.tmp`, JSON.stringify({ version: REEMBED_VERSION, rows }), { mode: 0o600 })
        await rename(`${stateFile}.tmp`, stateFile)
      },
    })
    console.log(`Re-embed complete: updated=${result.updated} skipped=${result.skipped} failed=${result.failed}`)
    if (result.failed) process.exitCode = 1
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error(`Re-embedding stopped. Check arguments, database access and checkpoint permissions. ${usage}`)
    process.exitCode = 1
  })
}
