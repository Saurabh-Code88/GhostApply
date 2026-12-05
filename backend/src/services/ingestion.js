import { greenhouseBoards } from '../config/greenhouse.js'
import { createProviderRegistry } from './providers.js'
import { createIngestionStore } from '../db/ingestion.js'
import { HttpError } from '../utils/httpError.js'
import { requireUserId } from '../utils/tenant.js'
import { discoveryCoverage } from '../utils/discoveryCoverage.js'

export function createIngestionService({ pool, environment = process.env, durableAdmission=false, store = createIngestionStore(pool,{durableAdmission}),
  retrieve = createProviderRegistry().retrieve, boards = () => greenhouseBoards(environment), now = () => new Date(), logger = console, onSnapshot = () => {} } = {}) {
  const active = new Set()
  return {
    async fetch(userId) {
      requireUserId(userId)
      if (active.has(userId)) throw new HttpError(409, 'FETCH_IN_PROGRESS', 'A fetch is already running for this account')
      if (active.size >= (environment.NODE_ENV==='production'?1:5)) throw new HttpError(503, 'FETCH_BUSY', 'Fetch capacity is busy; retry later')
      active.add(userId)
      const started = now()
      try {
        return await store.withOwner(userId, async session => {
          const companies = await retrieve(boards()), seen = new Set()
          const summary = { status: 'success', partialSuccess: false, companiesAttempted: companies.length, companiesSucceeded: 0, companiesFailed: 0,
            jobsRetrieved: 0, relevantJobs: 0, newJobsInserted: 0, existingJobsUpdated: 0, duplicatesSkipped: 0, invalidRecords: 0, durationMs: 0, companies: [] }
          summary.companiesSucceeded = companies.filter(company => company.status !== 'failed').length
          summary.companiesFailed = companies.length - summary.companiesSucceeded
          summary.jobsRetrieved = companies.reduce((count, company) => count + company.retrieved, 0)
          summary.invalidRecords = companies.reduce((count, company) => count + company.invalid, 0)
          summary.relevantJobs = companies.reduce((count, company) => count + company.jobs.filter(job => job.relevant).length, 0)
          summary.coverage = discoveryCoverage(companies.flatMap(company=>company.jobs))
          summary.companies = companies.map(company => ({ company: company.company, token: company.token, status: company.status,
            retrieved: company.retrieved, relevant: company.jobs.filter(job => job.relevant).length, invalid: company.invalid,
            coverage:discoveryCoverage(company.jobs),...(company.error ? { error: company.error } : {}) }))
          const failStorage = () => {
            summary.status = 'failed'; summary.partialSuccess = summary.newJobsInserted + summary.existingJobsUpdated > 0
            summary.durationMs = now() - started
            summary.storageError = { code: 'INGESTION_DATABASE_FAILED', message: 'Job storage is unavailable; already stored jobs are preserved' }
            logger.log(JSON.stringify({ event: 'greenhouse_fetch', ...summary }))
            const error = new HttpError(503, summary.storageError.code, summary.storageError.message)
            error.summary = summary
            return error
          }
          for (const company of companies) {
            for (const job of company.jobs) {
              if (!job.relevant) continue
              const key = `${job.source}:${job.boardToken}:${job.providerJobId}`
              if (seen.has(key)) { summary.duplicatesSkipped++; continue }
              seen.add(key)
              let outcome
              try { outcome = await session.save(job, now()) } catch {
                for (const source of companies) if(source.snapshot) { source.snapshot.storageFailure=true; source.snapshot.lifecycleAuthoritative=false }
                onSnapshot(companies.map(source=>source.snapshot).filter(Boolean))
                throw failStorage()
              }
              if (outcome === 'inserted') summary.newJobsInserted++
              else if (outcome === 'updated') summary.existingJobsUpdated++
              else summary.duplicatesSkipped++
            }
          }
          if (summary.companiesSucceeded) { try { await session.complete(now()) } catch {
            for(const source of companies)if(source.snapshot){source.snapshot.storageFailure=true;source.snapshot.lifecycleAuthoritative=false}
            onSnapshot(companies.map(source=>source.snapshot).filter(Boolean));throw failStorage()
          } }
          onSnapshot(companies.map(source=>source.snapshot).filter(Boolean))
          summary.partialSuccess = summary.companiesSucceeded > 0 && (summary.companiesFailed > 0 || summary.invalidRecords > 0)
          summary.status = !summary.companiesSucceeded ? 'failed' : summary.partialSuccess ? 'partial' : 'success'
          summary.durationMs = now() - started
          logger.log(JSON.stringify({ event: 'greenhouse_fetch', ...summary }))
          return summary
        })
      } finally { active.delete(userId) }
    }
  }
}
