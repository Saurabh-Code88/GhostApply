import { writeFile } from 'node:fs/promises'
import { createGreenhouse } from '../services/greenhouse.js'
import { greenhouseBoards } from '../config/greenhouse.js'
const companies = await createGreenhouse().retrieve(greenhouseBoards({}))
const report = JSON.stringify({ verifiedAt: new Date().toISOString(), companies: companies.map(({ company, token, status, retrieved, validRecords, invalid, jobs, error }) => ({ company, token, status, ...(status !== 'failed' ? { httpStatus: 200 } : {}), retrieved, valid: validRecords ?? jobs.length, relevant: jobs.filter(job => job.relevant).length, indiaExplicit: jobs.filter(job => job.relevant && job.locationEligibility !== 'unknown').length, unknownLocation: jobs.filter(job => job.relevant && job.locationEligibility === 'unknown').length, ...(error ? { error } : {}) })) }, null, 2)
if (process.argv[2] === '--record') await writeFile(new URL('../../../docs/SESSION_02_GREENHOUSE_VERIFICATION.json', import.meta.url), report + '\n')
console.log(report)
