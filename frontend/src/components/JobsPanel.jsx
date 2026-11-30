import { useEffect, useState } from 'react'
import { apiRequest, applicationUrl } from '../api.js'
export default function JobsPanel({ token, onUnauthorized }) {
  const [page, setPage] = useState(1), [today, setToday] = useState(false), [query, setQuery] = useState('')
  const [data, setData] = useState({ jobs: [], total: 0 }), [error, setError] = useState(''), [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    const params = new URLSearchParams({ page, limit: 20, today, ...(query ? { q: query } : {}) })
    apiRequest(`/api/jobs?${params}`, { token, signal: controller.signal }).then(setData).catch(failure => {
      if (failure.name === 'AbortError') return
      setData({ jobs: [], total: 0 }); setError(failure.message)
      if (failure.status === 401) onUnauthorized()
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, page, today, query, refresh, onUnauthorized])
  return <section>
    <h2>Jobs</h2>
    <p>Browse existing vacancies without a resume or AI credentials. Greenhouse ingestion and RAG are not implemented in Session 01.</p>
    <form className="toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(new FormData(event.currentTarget).get('q').trim()) }}>
      <input name="q" placeholder="Search title, company or description" maxLength={100} aria-label="Job search" />
      <button>Search</button><button type="button" className="secondary" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
      <label className="check"><input type="checkbox" checked={today} onChange={event => { setPage(1); setToday(event.target.checked) }} />First fetched today (UTC)</label>
    </form>
    {loading && <p role="status">Loading jobs...</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && data.jobs.length === 0 && <p>No jobs found. There is no active ingestion source in this foundation release.</p>}
    {!loading && !error && <p>{data.total} jobs</p>}
    {data.jobs.map(job => <article className="card" key={job.id}>
      <h3>{job.title}</h3><p>{job.company}{job.location ? ` - ${job.location}` : ''}</p>
      <p>{job.source} - First fetched {new Date(job.createdAt).toLocaleString()}</p>
      <details><summary>Job description</summary><p className="description">{job.description}</p></details>
      {applicationUrl(job.url) && <a href={applicationUrl(job.url)} target="_blank" rel="noopener noreferrer">Open original application</a>}
    </article>)}
    <div className="toolbar"><button className="secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {page}</span><button className="secondary" disabled={loading || page * 20 >= data.total} onClick={() => setPage(value => value + 1)}>Next</button></div>
  </section>
}
