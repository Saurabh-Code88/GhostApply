import { executePipeline } from '../utils/pipelineRun.js'
import { pipelineUserId } from '../utils/pipelineUser.js'
// src/agents/scheduler.js
import cron from 'node-cron'
import { runHuntAgent } from './huntAgent.js'
import { runMatchAgent } from './matchAgent.js'
import { checkForReplies } from './outreachAgent.js'
import { prisma } from '../db/client.js'

let _lastRun = null
let _pipelineRunning = false
let _runOwner = null

// Map of scheduleId → cron task, so we can stop/restart them on reload
const _cronTasks = new Map()

export function getLastRun(userId) { return _lastRun?.userId === userId ? _lastRun : null }
export function isPipelineRunning(userId) { return _pipelineRunning && (!userId || _runOwner === userId) }

async function getResumeKeywords(userId) {
  // Database errors propagate; malformed optional metadata can use defaults.
  const resume = await prisma.resume.findFirst({ where: { userId } })
  if (resume?.searchKeywords) {
    try {
      const keywords = JSON.parse(resume.searchKeywords)
      return Array.isArray(keywords) ? keywords.filter(value => typeof value === 'string') : null
    } catch { console.warn('Stored search keywords are invalid; using source defaults') }
  }
  return null
}

export async function runFullPipeline(userId) {
  pipelineUserId(userId)
  if (_pipelineRunning) throw new Error('Pipeline already running')
  _pipelineRunning = true
  _runOwner = userId
  const startTime = Date.now()
  try {
    const result = await executePipeline(userId, {
      hunt: async () => runHuntAgent({ keywords: await getResumeKeywords(userId), userId }),
      match: runMatchAgent,
      checkReplies: checkForReplies,
    })
    _lastRun = { ...result, userId, completedAt: new Date().toISOString(), duration: (Date.now() - startTime) / 60000,
      scraped: result.jobsDiscovered, newSaved: result.jobsStored, matched: result.matching.matched, replied: result.replies?.replied }
    return _lastRun
  } catch (error) {
    _lastRun = { ...error.summary, userId, status: 'failed', completedAt: new Date().toISOString() }
    throw error
  } finally { _pipelineRunning = false }
}

/**
 * Load all enabled schedules from DB and register cron jobs.
 * Stops any previously registered cron jobs first (hot-reload safe).
 */
export async function reloadSchedules() {
  // Stop all existing user-defined cron tasks
  for (const [id, task] of _cronTasks.entries()) {
    task.stop()
    _cronTasks.delete(id)
  }

  try {
    const schedules = await prisma.schedule.findMany({
      where: { enabled: true },
    })

    for (const schedule of schedules) {
      if (!cron.validate(schedule.cronExpr)) {
        console.warn(`  ⚠️ Invalid cron expression for schedule ${schedule.id}: ${schedule.cronExpr}`)
        continue
      }

      const task = cron.schedule(schedule.cronExpr, async () => {
        console.log(`\n⏰ Scheduled run triggered: "${schedule.name}" (${schedule.cronExpr})`)
        try {
          // Update lastRunAt
          await prisma.schedule.update({
            where: { id: schedule.id },
            data: { lastRunAt: new Date() },
          })
          await runFullPipeline(schedule.userId)
        } catch (err) {
          console.error(`  ❌ Scheduled run error for ${schedule.id}:`, err.message)
        }
      }, { timezone: schedule.timezone || 'Asia/Kolkata' })

      _cronTasks.set(schedule.id, task)
      console.log(`  ✅ Registered schedule: "${schedule.name}" → ${schedule.cronExpr} (${schedule.timezone})`)
    }

    console.log(`⏰ ${schedules.length} user schedule(s) loaded`)
  } catch (err) {
    console.error('  ❌ Failed to load schedules:', err.message)
  }
}

export function startScheduler() {
  console.log('⏰ Scheduler starting — loading user-defined schedules...')
  // Load user-defined schedules from DB
  reloadSchedules().catch(console.error)
}
