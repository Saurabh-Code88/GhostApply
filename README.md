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
| Embeddings | HuggingFace MiniLM (384-d) |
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
# Set at least: GROQ_API_KEY, HUGGINGFACE_API_KEY, JWT_SECRET, POSTGRES_PASSWORD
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
railway variables set HUGGINGFACE_API_KEY=...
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
HUGGINGFACE_API_KEY=...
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
│   │   │   └── embeddings.js       # HuggingFace all-MiniLM-L6-v2 embeddings util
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
