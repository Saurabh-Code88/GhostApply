# 👻 GhostApply

> You sleep. It hunts.

An **agentic job search engine** — on your configured schedules it scrapes Indeed + LinkedIn, scores each JD against your resume using RAG, researches the founder, drafts a personalized cold message, and tracks replies. You just approve and send.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│               React Dashboard                       │
│   Jobs · Outreach Inbox · Stats                     │
└──────────────────────┬──────────────────────────────┘
                       │ REST API
┌──────────────────────▼──────────────────────────────┐
│              Node.js Backend                        │
│                                                     │
│  ┌────────────┐  ┌────────────┐  ┌───────────────┐  │
│  │Hunt Agent  │  │Match Agent │  │Research Agent │  │
│  │Playwright  │  │RAG+pgvector│  │  MCP Tools    │  │
│  └────────────┘  └────────────┘  └───────────────┘  │
│                                                     │
│  ┌────────────────────────────────────────────────┐  │
│  │           Outreach Agent                       │  │
│  │   Gmail OAuth · LinkedIn Playwright            │  │
│  └────────────────────────────────────────────────┘  │
│                                                     │
│  ┌──────────────┐        ┌─────────────────────┐    │
│  │  PostgreSQL  │        │       Redis          │    │
│  │  + pgvector  │        │    (Bull queue)      │    │
│  └──────────────┘        └─────────────────────┘    │
└─────────────────────────────────────────────────────┘
```

## Pipeline (user-defined schedules)

```
Hunt → Match → Research → Draft → [You Approve] → Send → Track Replies
```

---

## Tech Stack

| Layer | Tech |
|---|---|
| Scraping | Playwright (Chromium) |
| Vector DB | PostgreSQL + pgvector |
| Embeddings | Local quantized Xenova/all-MiniLM-L6-v2 (384-d); hosted opt-in |
| LLM | Groq GPT-OSS (configurable 20B / 120B) |
| MCP Tools | Custom Node.js tools |
| Email | Gmail OAuth2 (googleapis) |
| LinkedIn | Playwright automation |
| Frontend | React + Vite |
| Scheduler | node-cron (per-user schedules) |
| Deploy | Docker Compose + Railway |

---

## Quick Start

### 1. Clone

```bash
git clone https://github.com/Saurabh-Code88/GhostApply.git ghostapply
cd ghostapply
```

### 2. Start infra

```bash
# Choose POSTGRES_PASSWORD for new databases; match backend DATABASE_URL.
# Existing volumes retain their existing credentials.
docker compose up postgres redis -d
```

### 3. Backend setup

```bash
cd backend
npm install
npx playwright install chromium
cp .env.example .env
# Fill in your API keys in .env
npm run db:migrate
# Existing databases without Prisma migration history need baseline review first.
npx prisma generate
npm run dev
```

### 4. Frontend setup

In a separate terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:5173
```

### 5. Upload resume

Register/sign in using the dashboard first. API examples below require your access token in `TOKEN`. Upload one PDF, at most 5 MB.

```bash
curl -X POST http://localhost:3001/api/jobs/resume/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "resume=@/path/to/resume.pdf"
```

### 6. Connect Gmail (optional)

Authenticated initiation returns JSON containing the Google authorization URL:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/auth/gmail
# Open the returned url in the browser; callback state expires in 10 minutes.
```

Gmail token storage is still shared in this revision. Multi-user Gmail use must wait
for the user-ID/token-path decision; no Connect Gmail button exists in this frontend.

### 7. LinkedIn discovery and manual fallback

Discovery is anonymous and does not need LinkedIn credentials or saved cookies.
In Hunt & Match, use **Import a LinkedIn job manually** when automated access is
restricted. Paste the title, company, full description and original job-view URL.
The server does not fetch this URL; it stores the job for the authenticated user
and invokes the existing matching service. Upload your resume first.

The legacy LinkedIn **outreach** login tool is separate from discovery. It stores
one shared cookie file and is unsuitable for a multi-user deployment. Do not use
that login endpoint or enable LinkedIn message sending in a multi-user MVP until
sessions are isolated per user. Never upload or commit session files. This MVP
adds no authentication session and does not attempt automated login.

### 8. Run pipeline

```bash
# Manual trigger:
curl -X POST http://localhost:3001/api/jobs/pipeline/run -H "Authorization: Bearer $TOKEN"

# Or use dashboard "▶ Run" button
```

---

## Deploy

### Docker Compose (full stack)

```bash
# From repo root — copy keys into a .env next to docker-compose.yml
cp .env.example .env
# Set at least: GROQ_API_KEY, JWT_SECRET, POSTGRES_PASSWORD
# Use a URI-safe password (for example random hex); the backend URL uses it directly.
# Existing Postgres volumes keep their existing password until explicitly rotated.

docker compose up --build -d
# App: http://localhost  |  API: http://localhost:3001/health
```

### Railway (backend)

```bash
npm install -g @railway/cli
railway login
railway init
# Add Postgres with pgvector (or pgvector/pgvector:pg16 image)
railway up

railway variables set JWT_SECRET="$(openssl rand -hex 32)"
railway variables set GROQ_API_KEY=...
# Only for EMBEDDING_PROVIDER=huggingface: set HUGGINGFACE_API_KEY
railway variables set FRONTEND_URL=https://your-frontend.example
railway variables set GMAIL_CLIENT_ID=...
railway variables set GMAIL_CLIENT_SECRET=...
railway variables set GMAIL_REDIRECT_URI=https://your-api.up.railway.app/auth/gmail/callback
```

Startup runs `prisma migrate deploy` then the API. Health check: `GET /health`.

### Frontend (split host)

Build with the public API origin:

```bash
cd frontend
docker build --build-arg VITE_API_URL=https://your-api.up.railway.app -t ghostapply-web .
```

Or keep `VITE_API_URL` empty when nginx proxies `/api` and `/auth` (compose default).

---

## Environment Variables

See `backend/.env.example`. Backend requires Node 20.x (matching the Dockerfile).
Set `GROQ_MODEL_FAST` / `GROQ_MODEL_QUALITY` to override the model defaults.

Required for production:

```env
DATABASE_URL=postgresql://ghost:ghost123@127.0.0.1:5433/ghostapply
JWT_SECRET=long-random-secret
GROQ_API_KEY=...
EMBEDDING_PROVIDER=local
# HUGGINGFACE_API_KEY is optional; required only for EMBEDDING_PROVIDER=huggingface
FRONTEND_URL=http://localhost:5173
```

---

## API Reference

All `/api/*` routes require `Authorization: Bearer <access-token>`.
`GET /auth/gmail` also requires authentication and returns `{ url }`.
`GET /health` returns 200 only when the database and vector setup are ready; otherwise 503.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/jobs` | List all jobs (filter by status, score) |
| GET | `/api/jobs/stats` | Aggregate stats |
| PATCH | `/api/jobs/:id` | Update job status |
| POST | `/api/jobs/resume/upload` | Upload resume PDF |
| POST | `/api/jobs/pipeline/run` | Trigger full pipeline |
| POST | `/api/outreach/send` | Send outreach for a job |
| POST | `/api/outreach/check-replies` | Check Gmail threads for replies |
| GET | `/api/outreach/logs` | Full outreach history |
| PATCH | `/api/outreach/draft/:jobId` | Update draft message |
| GET | `/auth/gmail` | Get Gmail OAuth URL (JWT required) |

---

## Project Structure

```
ghostapply/
├── backend/
│   ├── src/
│   │   ├── agents/
│   │   │   ├── huntAgent.js        # Playwright scraper (Indeed + LinkedIn)
│   │   │   ├── matchAgent.js       # RAG fit scoring
│   │   │   ├── researchAgent.js    # Founder info + news + draft
│   │   │   ├── outreachAgent.js    # Gmail + LinkedIn sending
│   │   │   └── scheduler.js        # 6AM cron pipeline
│   │   ├── mcp/
│   │   │   ├── mcpServer.js        # Core MCP tools
│   │   │   ├── gmailTool.js        # Gmail OAuth + send + reply tracking
│   │   │   └── linkedinTool.js     # LinkedIn session + messaging
│   │   ├── db/
│   │   │   └── client.js           # pgvector queries
│   │   ├── routes/
│   │   │   ├── jobs.js             # Job CRUD + pipeline trigger
│   │   │   └── outreach.js         # Send + track outreach
│   │   ├── utils/
│   │   │   └── embeddings.js       # Local MiniLM embeddings; optional hosted provider
│   │   └── index.js                # Express entry point
│   ├── prisma/
│   │   └── schema.prisma           # DB schema
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.jsx                 # Full dashboard (Jobs + Inbox + Stats)
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   ├── nginx.conf
│   └── Dockerfile
├── docker-compose.yml
├── railway.toml
└── README.md
```

---

## MCP Tools

| Tool | Description |
|---|---|
| `fetch_founder_info` | Finds founder LinkedIn + Twitter via Google |
| `fetch_company_news` | Latest news via Google News RSS |
| `draft_cold_message` | Personalized outreach via Groq |
| `scrape_job_description` | Full JD from any URL |
| `send_email` | Gmail OAuth send with smart subject |
| `check_replies` | Thread-based reply detection |
| `send_linkedin_message` | Connection request or direct message |

---

## The Pitch

> "GhostApply is an agentic job search engine I built out of frustration — it scrapes Indeed and LinkedIn on user-defined schedules, scores each JD against my resume using RAG and pgvector, researches the founder, and drafts a personalized cold message. I just approve and send. I used it to find this interview."

### Database readiness and migrations

The additional vector migration adds `vector(384)` columns idempotently. Runtime
`initDB` keeps its DDL fallback for older installations. Database connection startup
retries up to ten times; `/health` reports `db` and `vector` readiness. TLS certificate
verification stays enabled unless `DB_SSL_REJECT_UNAUTHORIZED=false` is explicitly set
for the raw pg pool. This flag does not configure Prisma TLS.

Postgres and Redis published ports bind to loopback in Compose. Redis remains an
infrastructure service but the current backend does not consume `REDIS_URL`.

## Local embeddings

The default provider is `local`: `Xenova/all-MiniLM-L6-v2` runs on the CPU through
`@huggingface/transformers` 3.8.1, with `dtype: 'q8'`, mean pooling and `normalize: true`.
The documented q8 suffix is `_quantized`, selecting `onnx/model_quantized.onnx`
(about 23 MB of weights). Output stays 384-dimensional; no vector migration is needed.
Input whitespace is collapsed and input is limited to 4000 characters before the
model tokenizer applies its own token limit. Quantization/tokenization can differ
from hosted vectors, so re-embed both resumes and jobs before comparing them.

API references: [model and pooling](https://huggingface.co/Xenova/all-MiniLM-L6-v2),
[dtype mapping](https://github.com/huggingface/transformers.js/blob/3.8.1/src/utils/dtypes.js),
[cache setting](https://huggingface.co/docs/transformers.js/v3.8.1/en/api/env).

From the backend directory, install the pinned dependency and update the lockfile:

```powershell
npm install --save-exact @huggingface/transformers@3.8.1
node --test test/*.test.js
```

The dependency was added without installing it or regenerating the lockfile.
**Run the install command before a Docker build**: Docker retains `npm ci`, which
requires the updated lockfile. No dependency upgrade or model download was performed
as part of this change. Use Node 20.x, matching the backend engines and image.

Configuration:

- `EMBEDDING_PROVIDER=local` (default), or explicitly `huggingface` to use the existing
  hosted endpoint. Local failures never silently switch to hosted inference.
- `EMBEDDING_CACHE_DIR` overrides the cache path. Otherwise it is `DATA_DIR/models`
  when DATA_DIR is set, or `backend/.cache/models` relative to the project, not cwd.
- `HUGGINGFACE_API_KEY` is optional for local inference, required only for hosted.
  The public local model does not require a key. First use still needs access to
  public model files unless the cache has already been populated.

### Deployment and memory

The image now uses Debian bookworm slim instead of Alpine, providing glibc for
native ONNX runtime. The node user can write `/app/data/models` and
`/app/.cache/models`. Compose's existing backend data volume preserves the default
model cache across container recreation. A custom cache path must also be writable
and persisted if desired; keep custom caches outside tracked source.

Models are **not pre-downloaded during the Docker build**. This avoids embedding
weights in the image (at least about 23 MB plus tokenizer/config files), but the
first embedding is slower and requires outbound model-file access. A prewarmed
persistent cache avoids repeated downloads. No model download was run here.

One pipeline/model stays resident in RAM per backend process. RAM use exceeds the
weight-file size because ONNX sessions, tokenizers and inference buffers also use
memory; multiple workers multiply that cost. Measure RSS under your workload before
setting deployment memory limits. The Debian image and native libraries also change
image size; no image build or runtime memory measurement was performed.

### Resume readiness and failures

Resume uploads return `embeddingReady: true` only after the vector is stored.
When text is saved but embedding fails, the response has `success: false`,
`resumeSaved: true`, `embeddingReady: false`, a human-readable `error`, and an
`embeddingErrorCategory`. This partial result currently uses HTTP 200; callers must
check the JSON flags. The previous resume vector is cleared before new inference,
so failed replacement uploads do not retain the old text's vector.

Success logs include `Embedding succeeded: provider=local dimensions=384` followed
by `Resume embedding saved: embeddingReady=true dimensions=384`. Failure lines
identify `model_load_failed`, `provider_quota` (HTTP 402), `network`, `invalid_output`,
or a configuration/inference/storage category without logging keys or raw URLs.

### Re-embed existing records

The script always uses local embeddings. Run it with an explicit owner ID:

```powershell
npm run reembed -- YOUR_USER_ID
# Resume an interrupted run: repeat the same command.
npm run reembed -- YOUR_USER_ID --force
# Administrators only: explicit all-user scope prints a warning.
npm run reembed -- --all
```

Valid IDs are Prisma CUIDs, UUIDs, or positive integer strings. Work is paged in
batches of ten, processed sequentially. Checkpoints under `backend/.cache/reembed`
contain IDs and text fingerprints, not source text. Rows with matching checkpoints
and a non-null vector are skipped; `--force` ignores the prior checkpoint. Failed
rows are retried on the next invocation, and a nonzero exit code signals failures.
Run only one script for the scope at a time and avoid concurrent uploads/edits:
updates check the row timestamp and owner to avoid overwriting changed rows.
If another provider overwrites vectors later, rerun with `--force`.

No database schema is changed. The script does not recalculate stored fit scores;
use the existing matching flow separately when you want to rescore jobs.

## Resilient hunting and independent matching

Indeed and LinkedIn run independently in separate browser lifecycles. A transient
navigation/context/network/server failure may retry once. Login walls, CAPTCHAs,
access denials and source rate limits stop that source without retry or bypass.
Partial source results survive a later failure. Empty results are reported as
`empty`; restrictions as `skipped`; scraper errors as `failed`.

The pipeline always attempts matching after sourcing, including sourcing failures.
Matching considers the owner's existing `PENDING` jobs, not only fresh hunt IDs,
up to the existing 50-job batch limit (newest first, title/company deduplicated).
Repeat matching to drain pending batches. Already scored or selected/sent jobs are
not reset or rescored. A missing/invalid resume or job vector is repaired using the
existing embedding provider. Repair failures remain explicit; job failures stay
pending and cause a failed run instead of a false success.

From the backend directory, use the actual app user ID:

```powershell
npm run match -- u_1700000000000_abc123
npm run embed -- u_1700000000000_abc123  # Alias for independent matching
npm run scrape -- u_1700000000000_abc123 # Sourcing only
node --test test/*.test.js
```

The npm scripts replace the old argument-less direct agent entry points. Matching
loads no scraper/browser modules, validates the user and resume, and closes Prisma
and pg clients when complete. These commands write vectors/scores and may contact
embedding/Groq services when run; they were not executed against live data here.

JSON `hunt_summary`, `matching_summary` and `pipeline_summary` logs report source
statuses, discovered/stored jobs, existing jobs considered, eligible/scored jobs,
embedding repairs, vector-only fallbacks, scoring failures and the top ten scores.
Only job title/company and scores appear in the top ten, never resume text/tokens.
Role-filtered records have no fabricated score; low-vector filtered records retain
the measured vector score. Weights, threshold 52, vector floors and JSON validation
remain unchanged. Database errors propagate and CLI failures exit nonzero.

Matching allows one active run per process, scores sequentially, and retains role
and vector prefilters. It makes at most 50 Groq analyses, normally one request each,
with one additional request only for empty/truncated content: **100 HTTP requests
maximum per matching run**, excluding other concurrent application workflows.
Groq SDK automatic retries are disabled for this client, with a 30-second request
timeout and pacing between jobs. HTTP 429 stops further Groq analyses in the run
and honors Retry-After (or a 60-second cooldown) in this process. Remaining jobs use
real vector-only fallback. Separate server/CLI processes do not share this lock or
cooldown; avoid concurrent matching processes against the same quota/user.

Offline regression tests mock sites, embeddings, Groq and databases. Live site
selectors, model loading, database state and deployed behavior require separate
manual validation. No schema migration or Gmail implementation changes are included.


## LinkedIn discovery MVP validation

The default source flags are `LINKEDIN_ENABLED=true` and `INDEED_ENABLED=false`.
Set both false to run matching against existing jobs without sourcing; `npm run
match -- <userId>` is the browser-free matching command. The scheduler, Hunt API,
and full pipeline all use these flags. A disabled source is reported as skipped
with reason `disabled`; it does not degrade an otherwise successful pipeline.

From the backend directory (PowerShell):

```powershell
node --test test/*.test.js
$env:LINKEDIN_ENABLED = 'true'
$env:INDEED_ENABLED = 'false'
# Intentionally contacts LinkedIn; run only during your manual live validation:
npm run scrape:linkedin -- u_1700000000000_replace
# Separately runs existing embedding/scoring services, without a browser:
npm run match -- u_1700000000000_replace
```

Replace the example ID with your actual `u_<timestamp>_<random>` user ID.
The isolated LinkedIn CLI always disables Indeed and honors LINKEDIN_ENABLED.
Each keyword has at most two navigation attempts, with five bounded snapshots
per attempt. The outer source wrapper does not multiply exhausted retries.
Login/authwall/checkpoint/challenge redirects, visible CAPTCHA/login forms,
access denial and HTTP 429 stop immediately. No proxy, CAPTCHA bypass, alternate
source or shared account is used. A visible no-results indicator is distinct
from a timeout or an unknown layout. Collected results survive later failures.
`linkedin_source_failure` logs only phase, navigation count and safe reason;
`hunt_summary` and `pipeline_summary` expose source outcomes and match results.
Existing user-scoped deduplication, embeddings, vector scores, prefilters and
Groq JSON validation remain unchanged. Matching retains the 50-job cap and at
most two Groq attempts per eligible job (100 requests maximum per matching run).

Open Hunt & Match, upload a resume, then import a job you can view. Check the
import response and All jobs view; a stored job is not proof it was scored.
The response includes matching status/counters, or an explicit stored-but-matching
failure. Retry `npm run match -- <userId>` after correcting resume/embedding/DB
readiness. Imports reuse the existing technical-role eligibility filters. URL
tracking parameters are discarded; the original LinkedIn job ID is retained.
Posting the same owned canonical URL reuses that record. The current globally
unique Job.url can reject the same posting for a second user; import reports a
conflict without revealing another user's record. Changing this uniqueness rule
requires a separate schema decision and is not part of this MVP.

### Navigation evidence and deployment limits

At base commit `fc74fd3`, discovery suppressed the network-idle timeout and then
used independent raw page evaluations for scrolling and extraction. Redirects
can destroy their document context. That is a code-supported race, not proof of
the specific runtime trigger: no failing trace, redirect history or live scrape
was available during implementation. The discovery browser never loads the
outreach session file, so an expired saved outreach session is not established
as the cause. New safe phase/navigation diagnostics help narrow a live failure.

The Docker runtime already uses Debian Node 20, installed system Chromium and
headless Playwright by default, with no Windows executable path. Keep
PLAYWRIGHT_HEADLESS unset or true on a server. Discovery uses fresh anonymous
contexts and needs no cookie file or persistent authentication filesystem.
Embedding downloads/cache still need outbound access on first use, writable
DATA_DIR/models and enough RAM; persist that directory to avoid repeat downloads.

Railway builds from the repository root using Dockerfile.railway; Compose keeps
its backend-context Dockerfile. Both use the same Debian/Chromium/non-root
runtime, migration/start command and /health check. Root and backend Docker
ignore files exclude private environments, uploads, caches and session state.
Set source flags, normal backend environment variables and FRONTEND_URL in
Railway; configure frontend VITE_API_URL at build time. The deployed branch and
service settings must be checked in Railway itself. Build/start still runs the
existing migrations; none were run during this implementation.

Deploy only one scheduler instance: schedules and pipeline locks are in memory.
Run summaries are owner-filtered but only the most recent run is held per
process. Restarts erase summaries; multiple replicas are not coordinated.
Legacy LinkedIn outreach's shared cookies remain a blocker to enabling that
separate feature for multiple users; per-user outreach sessions are deferred.
No live browser, database, model download, Docker build, Railway deployment,
Groq scoring or frontend end-to-end run was performed. Offline mocks validate
failure handling, not LinkedIn availability or selector compatibility today.


### Temporary LinkedIn runtime diagnostics

Enable only for a local diagnostic run. The dedicated command performs one
keyword search, with the existing maximum of two navigation attempts; it does
not connect to the database, fetch job descriptions, embed jobs or score them.
It loads no private environment file. Existing Playwright browser installation
and PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH settings still apply; no browser is
downloaded by this command.

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
$env:LINKEDIN_DEBUG = 'true'
$env:PLAYWRIGHT_HEADLESS = 'false'
npm run debug:linkedin -- "junior backend developer India"
Get-ChildItem .diagnostics/linkedin | Sort-Object LastWriteTime -Descending
Remove-Item Env:LINKEDIN_DEBUG
Remove-Item Env:PLAYWRIGHT_HEADLESS
```

JSONL logs and failure PNGs are saved under backend/.diagnostics/linkedin and
excluded from Git and both Docker build contexts. Screenshots are viewport-only
with inputs, textareas and editable fields masked. Keep screenshots local and
review them before sharing; a page image can contain site-provided personal
information. Debug mode is strictly LINKEDIN_DEBUG=true, and performs no file
writes, event subscriptions or diagnostic probes when disabled.

Each log records UTC timestamps, sanitized main-frame destinations, main document
HTTP statuses, HTTP redirect destinations and redirect origins. Query strings,
fragments and URL userinfo are removed. Page state includes a sanitized title,
job-card count, login wall/CAPTCHA/restriction booleans and probe availability;
body text, cookies, request/response headers and credentials are never logged.
Failure records include the exact wrapped Playwright operation and a sanitized
stack (Playwright call-log payloads are excluded). Best-effort probes/screenshots
have bounded timeouts; failure to collect evidence must not abort cleanup.

The epoch guard previously fabricated an Execution-context-destroyed message
when any main-frame transition occurred during a completed snapshot. That can
include ordinary redirects; it is not proof that Playwright threw an exception.
Its conservative discard/retry behavior remains unchanged, but it now reports
reason navigation_epoch_changed, origin navigation_guard and operation
navigation_epoch_comparison. Actual wrapped API failures report origin
playwright_operation with their API name; restrictions report access_guard.
The debug log retains the original operation exception if the access recheck
subsequently identifies a restriction. Restrictions are not retried or bypassed.
The existing observed counters alone cannot identify which case caused the live
failure. Discovery is not claimed fixed; inspect runtime evidence first.
