# 👻 GhostApply

> You sleep. It hunts.

An **agentic job search engine** — every morning it scrapes Indeed + LinkedIn, scores each JD against your resume using RAG, researches the founder, drafts a personalized cold message, and tracks replies. You just approve and send.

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

## Pipeline (runs daily 6 AM IST)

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
git clone https://github.com/yourusername/ghostapply
cd ghostapply
```

### 2. Start infra

```bash
docker-compose up postgres redis -d
```

### 3. Backend setup

```bash
cd backend
npm install
npx playwright install chromium
cp .env.example .env
# Fill in your API keys in .env
npx prisma migrate dev --name init
npx prisma generate
npm run dev
```

### 4. Frontend setup

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:5173
```

### 5. Upload resume

```bash
curl -X POST http://localhost:3001/api/jobs/resume/upload \
  -F "resume=@/path/to/resume.pdf"
```

### 6. Connect Gmail (optional)

```bash
# Visit in browser:
open http://localhost:3001/auth/gmail
# Authorize → tokens saved automatically
```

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
curl -X POST http://localhost:3001/api/jobs/pipeline/run

# Or use dashboard "▶ Run" button
```

---

## Deploy

### Docker Compose (full stack)

```bash
# From repo root — copy keys into a .env next to docker-compose.yml
cp backend/.env.example .env
# Set at least: GROQ_API_KEY, HUGGINGFACE_API_KEY, JWT_SECRET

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

See `backend/.env.example`. Required for production:

```env
DATABASE_URL=postgresql://ghost:ghost123@127.0.0.1:5433/ghostapply
JWT_SECRET=long-random-secret
GROQ_API_KEY=...
HUGGINGFACE_API_KEY=...
FRONTEND_URL=http://localhost:5173
```

---

## API Reference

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
| GET | `/auth/gmail` | Start Gmail OAuth flow |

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

> "GhostApply is an agentic job search engine I built out of frustration — it scrapes Indeed and LinkedIn every morning, scores each JD against my resume using RAG and pgvector, researches the founder, and drafts a personalized cold message. I just approve and send. I used it to find this interview."
