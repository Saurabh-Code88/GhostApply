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

### 7. Connect LinkedIn (optional)

```bash
# Run once to save session:
node -e "
import('./backend/src/mcp/linkedinTool.js').then(m =>
  m.linkedInLogin({ email: 'you@gmail.com', password: 'yourpass' })
)
"
```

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
