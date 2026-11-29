// src/index.js
import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { initDB, getDBHealth } from './db/client.js'
import { startScheduler } from './agents/scheduler.js'
import jobsRouter from './routes/jobs.js'
import outreachRouter from './routes/outreach.js'
import authRouter from './routes/auth.js'
import scheduleRouter from './routes/schedule.js'
import { requireAuth } from './middleware/requireAuth.js'

const app = express()
const PORT = process.env.PORT || 3001

// Required behind Railway / reverse proxies
app.set('trust proxy', 1)

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}))
app.use(express.json({ limit: '2mb' }))

// Public routes (no auth needed)
app.use('/auth', authRouter)

// Health check (public)
app.get('/health', async (_, res) => {
  const health = await getDBHealth()
  const ready = health.db === 'up' && health.vector === 'ready'
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'not_ready',
    ...health,
    timestamp: new Date().toISOString(),
  })
})

// Protected routes — require valid JWT
app.use('/api/jobs', requireAuth, jobsRouter)
app.use('/api/outreach', requireAuth, outreachRouter)
app.use('/api/schedules', requireAuth, scheduleRouter)

function assertEnv() {
  const missing = []
  if (!process.env.DATABASE_URL) missing.push('DATABASE_URL')
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET')
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.GROQ_API_KEY) missing.push('GROQ_API_KEY')
    if (process.env.EMBEDDING_PROVIDER === 'huggingface' && !process.env.HUGGINGFACE_API_KEY) missing.push('HUGGINGFACE_API_KEY')
    if (process.env.JWT_SECRET === 'change-me-to-a-long-random-string') {
      missing.push('JWT_SECRET(real value)')
    }
  }
  if (missing.length) {
    throw new Error(`Missing required env: ${missing.join(', ')}`)
  }
}

// Startup
async function start() {
  try {
    assertEnv()
    await initDB()
    startScheduler()
    app.listen(PORT, () => {
      console.log(`\n👻 GhostApply backend running on http://localhost:${PORT}`)
      console.log(`   Health: http://localhost:${PORT}/health\n`)
    })
  } catch (err) {
    console.error('Failed to start: check required environment variables and database availability')
    process.exit(1)
  }
}

start()
