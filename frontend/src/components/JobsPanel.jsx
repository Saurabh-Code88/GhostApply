import { useEffect, useState } from 'react'
import { apiRequest, applicationUrl } from '../api.js'
const label = value => value?.replaceAll('_', ' ') || 'unknown'
const date = value => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Not fetched yet'
export default function JobsPanel({ token, onUnauthorized }) {
  const [page, setPage] = useState(1), [today, setToday] = useState(true), [filters, setFilters] = useState({})
  const [data, setData] = useState({ jobs: [], total: 0 }), [stats, setStats] = useState(null)
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [fetching, setFetching] = useState(false)
  const [summary, setSummary] = useState(null), [refresh, setRefresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    const params = new URLSearchParams({ page, limit: 20, today, source: 'greenhouse', ...filters })
    Promise.all([apiRequest(`/api/jobs?${params}`, { token, signal: controller.signal }), apiRequest('/api/jobs/stats', { token, signal: controller.signal })])
      .then(([jobs, counts]) => { setData(jobs); setStats(counts) }).catch(failure => {
        if (failure.name === 'AbortError') return
        setData({ jobs: [], total: 0 }); setStats(null); setError(failure.message)
        if (failure.status === 401) onUnauthorized()
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, page, today, filters, refresh, onUnauthorized])
  async function fetchJobs() {
    if (fetching) return
    setFetching(true); setError(''); setSummary(null)
    try {
      const result = await apiRequest('/api/jobs/fetch', { token, method: 'POST' })
      setSummary(result.summary); setPage(1); setRefresh(value => value + 1)
    } catch (failure) {
      setError(failure.message); setSummary(failure.summary || null)
      if (failure.summary?.newJobsInserted || failure.summary?.existingJobsUpdated) setRefresh(value => value + 1)
      if (failure.status === 401) onUnauthorized()
    } finally { setFetching(false) }
  }
  return <section>
    <h2>Greenhouse jobs</h2>
    <p>Public company boards. No resume or AI credentials required. Location eligibility and experience labels are deterministic estimates; check the original vacancy.</p>
    <button disabled={fetching} onClick={fetchJobs}>{fetching ? 'Fetching company boards...' : 'Fetch Jobs'}</button>
    {stats && <div className="toolbar" aria-label="Dashboard statistics"><p>Total: {stats.total}</p><p>First fetched today: {stats.today}</p><p>Companies: {stats.companies}</p><p>Last successful fetch: {date(stats.lastSuccessfulFetchAt)}</p></div>}
    {summary && <div role="status" className="card"><p>Fetch {summary.status}: {summary.companiesSucceeded}/{summary.companiesAttempted} boards succeeded; {summary.jobsRetrieved} jobs retrieved; {summary.relevantJobs} relevant; {summary.newJobsInserted} new; {summary.existingJobsUpdated} updated; {summary.duplicatesSkipped} unchanged/duplicate; {summary.invalidRecords} invalid.</p>
      {summary.storageError && <p role="alert">{summary.storageError.message}</p>}
      {summary.partialSuccess && <p>Partial success. Available results were saved; some company requests or records failed.</p>}
      <details><summary>Company results</summary><ul>{summary.companies.map(company => <li key={company.token}>{company.company}: {company.status}, {company.relevant} relevant{company.error ? ` - ${company.error.message}` : ''}</li>)}</ul></details></div>}
    <form className="toolbar" onSubmit={event => {
      event.preventDefault(); setPage(1)
      setFilters(Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)))
    }}>
      <input name="q" placeholder="Search title or company" maxLength={100} aria-label="Job search" />
      <input name="location" placeholder="Location" maxLength={100} aria-label="Location" />
      <select name="roleCategory" aria-label="Role category"><option value="">All roles</option>{['software','backend','frontend','full_stack','ai_ml','data','devops','qa'].map(x => <option key={x} value={x}>{label(x)}</option>)}</select>
      <select name="experienceLevel" aria-label="Experience"><option value="">All experience</option>{['internship','entry_level','junior','experienced','senior','unknown'].map(x => <option key={x} value={x}>{label(x)}</option>)}</select>
      <select name="employmentType" aria-label="Employment type"><option value="">All employment</option>{['internship','full_time','part_time','contract','temporary','unknown'].map(x => <option key={x} value={x}>{label(x)}</option>)}</select>
      <select name="locationEligibility" aria-label="India eligibility"><option value="">India and uncertain locations</option><option value="india">India</option><option value="india_remote">India-eligible remote</option><option value="unknown">Eligibility unknown</option></select>
      <button>Apply filters</button><button type="button" className="secondary" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </form>
    <div className="toolbar"><button className={today ? '' : 'secondary'} onClick={() => { setToday(true); setPage(1) }}>Fetched Today (IST)</button><button className={!today ? '' : 'secondary'} onClick={() => { setToday(false); setPage(1) }}>All Jobs</button></div>
    {loading && <p role="status">Loading jobs...</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && data.jobs.length === 0 && <p>No jobs found for these filters. Fetch company boards or select All Jobs.</p>}
    {!loading && !error && <p>{data.total} jobs match these filters</p>}
    {!loading && data.jobs.map(job => <article className="card" key={job.id}>
      <h3>{job.title}</h3><p>{job.company}{job.location ? ` - ${job.location}` : ''}</p>
      <p>{label(job.experienceLevel)} | {label(job.roleCategory)} | {label(job.employmentType)} | {label(job.locationEligibility)}</p>
      <p>First fetched {date(job.createdAt)}</p><p className="description">{job.description.slice(0, 350)}{job.description.length > 350 ? '...' : ''}</p>
      <details><summary>Full job description</summary><p className="description">{job.description}</p></details>
      {applicationUrl(job.url) && <a href={applicationUrl(job.url)} target="_blank" rel="noopener noreferrer">Open original application</a>}
    </article>)}
    <div className="toolbar"><button className="secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page}</span><button className="secondary" disabled={loading || page * 20 >= data.total} onClick={() => setPage(value => value + 1)}>Next</button></div>
  </section>
}
