import { EmbeddingError } from '../utils/embeddingErrors.js'
import { buildPoolConfig } from '../utils/dbConfig.js'
import { connectWithRetry } from '../utils/dbRetry.js'
import { requireUserId } from '../utils/tenant.js'
// src/db/client.js
import { PrismaClient } from '@prisma/client'
import pg from 'pg'

// Prisma client (for ORM queries) — reads DATABASE_URL from .env
export const prisma = new PrismaClient()

// Raw pg pool uses the native URL parser and explicit TLS verification policy.
const pool = new pg.Pool(buildPoolConfig(process.env.DATABASE_URL, process.env.DB_SSL_REJECT_UNAUTHORIZED))
let dbReady = false
let vectorReady = false

pool.on('error', () => {
  dbReady = false
  console.warn('Database idle connection error')
})

export async function getDBHealth() {
  try {
    await pool.query({ text: 'SELECT 1', query_timeout: 2000 })
    dbReady = true
  } catch {
    dbReady = false
  }
  return { db: dbReady ? 'up' : 'down', vector: dbReady && vectorReady ? 'ready' : 'not_ready' }
}

// Run once on startup - enables pgvector extension and ensures embedding columns exist
export async function initDB() {
  vectorReady = false
  const client = await connectWithRetry(pool)
  dbReady = true
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS vector')
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'resumes' AND column_name = 'embedding') THEN
          ALTER TABLE resumes ADD COLUMN embedding vector(384);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'embedding') THEN
          ALTER TABLE jobs ADD COLUMN embedding vector(384);
        END IF;
      END $$;
    `)
    vectorReady = true
    console.log('✅ pgvector extension & embedding columns ready')
  } catch (err) {
    console.warn('pgvector initialization failed; health will report not_ready')
  } finally {
    client.release()
  }
}

// Store embedding for a resume (uses ::vector cast for pgvector)
export async function saveResumeEmbedding(resumeId, embedding, userId) {
  const client = await pool.connect()
  try {
    const embeddingStr = '[' + Array.from(embedding).join(',') + ']'
    const result = await client.query(
      'UPDATE resumes SET embedding = $1::vector WHERE id = $2 AND userid = $3',
      [embeddingStr, resumeId, requireUserId(userId)]
    )
    if (result.rowCount !== 1) throw new EmbeddingError('storage_failed')
  } catch {
    throw new EmbeddingError('storage_failed')
  } finally {
    client.release()
  }
}

// Store embedding for a job (uses ::vector cast for pgvector)
export async function saveJobEmbedding(jobId, embedding, userId) {
  const client = await pool.connect()
  try {
    const embeddingStr = '[' + Array.from(embedding).join(',') + ']'
    const result = await client.query(
      'UPDATE jobs SET embedding = $1::vector WHERE id = $2 AND userid = $3',
      [embeddingStr, jobId, requireUserId(userId)]
    )
    if (result.rowCount !== 1) throw new Error('Job embedding write failed')
  } catch {
    throw new Error('Job embedding persistence failed')
  } finally {
    client.release()
  }
}

// Cosine similarity search — find jobs most similar to resume
export async function findMatchingJobs(resumeEmbedding, userId, limit = 20) {
  const client = await pool.connect()
  try {
    const result = await client.query(
      `SELECT id, title, company, location, salary, url, source, postedat,
              1 - (embedding <=> $1::vector) AS similarity
       FROM jobs
       WHERE embedding IS NOT NULL
         AND status = 'PENDING'
         AND userid = $3
       ORDER BY embedding <=> $1::vector
       LIMIT $2`,
      [`[${resumeEmbedding.join(',')}]`, limit, requireUserId(userId)]
    )
    return result.rows
  } finally {
    client.release()
  }
}

export default pool
