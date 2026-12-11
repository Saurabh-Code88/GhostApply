<div align="center">

# GhostApply

**An agentic AI career intelligence platform for early-career software professionals.**

Discover smarter. Match with evidence. Prepare with confidence.

[![Live application](https://img.shields.io/badge/Live-Application-a78bfa?style=for-the-badge&logo=render&logoColor=white)](https://ghostapply-lrte.onrender.com/)
[![Release](https://img.shields.io/badge/Release-v4.0.0-272039?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Saurabh-Code88/GhostApply/tree/v4.0.0)

![React](https://img.shields.io/badge/React-18181b?style=flat-square&logo=react&logoColor=a78bfa)
![Node.js](https://img.shields.io/badge/Node.js-18181b?style=flat-square&logo=nodedotjs&logoColor=a78bfa)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18181b?style=flat-square&logo=postgresql&logoColor=a78bfa)
![pgvector](https://img.shields.io/badge/pgvector-18181b?style=flat-square&logoColor=a78bfa)
![RAG](https://img.shields.io/badge/Hybrid_RAG-272039?style=flat-square)
![Multi Agent](https://img.shields.io/badge/Agentic_Workflows-272039?style=flat-square)
![Docker](https://img.shields.io/badge/Docker-18181b?style=flat-square&logo=docker&logoColor=a78bfa)

[Features](#what-ghostapply-does) · [Product showcase](#product-showcase) · [Architecture](#system-architecture) · [Setup](#local-development) · [Release](#production-release)

</div>

> **Live private beta · v4.0.0** — deployed on Render with Neon PostgreSQL. Public registration is disabled. The free backend may experience cold starts. All applications and outreach remain under human control.

[![GhostApply v4 home dashboard](docs/screenshots/v4/home.png)](docs/screenshots/v4/home.png)

## Why GhostApply?

Job boards optimize for vacancy volume, not necessarily candidate suitability. A fresher can spend hours filtering senior roles, checking graduation restrictions, comparing technical requirements, researching companies and preparing repetitive application documents.

GhostApply brings those tasks into a single, evidence-grounded workspace. It combines employer-source discovery, local semantic retrieval, eligibility-aware matching, company research and editable application preparation. Instead of promising automated hiring outcomes, it gives candidates a traceable basis for deciding what to pursue.

## What GhostApply does

| Capability | Implementation |
| --- | --- |
| **Discover** | Query-driven searches across supported employer catalogs, ATS boards and watchlists; normalize and deduplicate vacancies. |
| **Match** | Rank roles using resume skills, semantic similarity and saved preferences, separately assessing explicit eligibility constraints. |
| **Research** | Gather company and vacancy evidence with original source references. |
| **Prepare** | Create private, editable application packages from candidate and employer evidence; optional AI drafting. |
| **Track** | Manage shortlists, linked application packages, application statuses, notes and follow-ups. |
| **Ask AI** | Search saved jobs without an LLM or explicitly request Groq-assisted evidence selection. |
| **Orchestrate** | Persist workflow runs, stage progress, partial failures and review actions. Recurring execution is disabled in production. |
| **Personalize** | Confirm candidate facts independently of resume suggestions and configure search preferences. |

## Product showcase

Actual v4 interface captures. Click any screenshot to inspect it at full resolution. The displayed listings and counts are point-in-time observations, not verified current availability or hiring guarantees.

<table>
<tr>
<td width="50%" valign="top">
<b>01 / Live discovery</b><br><sub>Natural-language search, saved results, filters and list/grid views.</sub><br><br>
<a href="docs/screenshots/v4/discover.png"><img src="docs/screenshots/v4/discover.png" alt="GhostApply Discover workspace" width="100%"></a>
</td>
<td width="50%" valign="top">
<b>02 / Personalized matching</b><br><sub>Eligibility categories, relevant skills and direct preparation actions.</sub><br><br>
<a href="docs/screenshots/v4/for-you.png"><img src="docs/screenshots/v4/for-you.png" alt="GhostApply For You recommendations" width="100%"></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<b>03 / Application preparation</b><br><sub>A completed preparation run and private draft package.</sub><br><br>
<a href="docs/screenshots/v4/applications.png"><img src="docs/screenshots/v4/applications.png" alt="GhostApply application preparation workspace" width="100%"></a>
</td>
<td width="50%" valign="top">
<b>04 / AI assistant</b><br><sub>Separate retrieval and AI actions, optional personalization and strict constraints.</sub><br><br>
<a href="docs/screenshots/v4/ai-assistant.png"><img src="docs/screenshots/v4/ai-assistant.png" alt="GhostApply AI assistant query interface" width="100%"></a>
</td>
</tr>
<tr>
<td colspan="2" valign="top">
<b>05 / Candidate profile</b><br><sub>User-confirmed facts, search preferences and resume management. Sensitive fields are not shown populated in this capture.</sub><br><br>
<a href="docs/screenshots/v4/profile.png"><img src="docs/screenshots/v4/profile.png" alt="GhostApply candidate profile with unpopulated sensitive fields" width="100%"></a>
</td>
</tr>
</table>

The interface also supports responsive layouts, persistent dark/light themes, a keyboard command palette, job-detail drawers and an activity inbox.

## Agentic workflow

```mermaid
flowchart TD
    P[Resume + confirmed candidate facts + preferences] --> H[01 / Hunt Agent]
    H --> I[Normalize, deduplicate and index]
    I --> M[02 / Match Agent]
    P --> M
    M --> G{Eligibility assessment}
    G -->|Compatible with known requirements| R[03 / Research Agent]
    G -->|Uncertain| V[Manual verification]
    G -->|Known conflict| X[Exclude from automatic preparation]
    V --> U[Candidate review]
    R --> A[04 / Preparation Agent]
    A --> U
    U --> T[Application tracker]
    U --> L[Original employer application page]
```

Each stage has a specific purpose; this is a coordinated workflow rather than an unrestricted autonomous LLM loop. Discovery, retrieval, eligibility assessment and deterministic document preparation can work without a Groq request. The candidate controls application submission and outreach.

## System architecture

```mermaid
flowchart TD
    User[Authenticated candidate] --> UI[React + Vite / Render static site]
    UI -->|HTTPS + JWT| API[Node.js + Express / Docker on Render]
    API --> Auth[Authentication + owner-scoped access]
    API --> Orchestrator[Persistent workflow orchestration]
    subgraph Agents[Career intelligence services]
        H[Hunt]
        M[Match]
        R[Research]
        P[Preparation]
    end
    Orchestrator --> H
    Orchestrator --> M
    Orchestrator --> R
    Orchestrator --> P
    H --> ATS[Public employer sources and ATS adapters]
    H --> DB[(Neon PostgreSQL + pgvector)]
    API --> Retrieval[Hybrid retrieval + evidence validation]
    Retrieval --> DB
    Retrieval --> Model[Local MiniLM / Transformers.js / ONNX]
    M --> Retrieval
    M --> DB
    R --> DB
    P --> DB
    API --> Tracker[Application tracker + notifications]
    Tracker --> DB
    Retrieval -->|Optional Ask AI| LLM[Groq]
    P -->|Explicit optional AI drafting| LLM
    Orchestrator --> DB
```

PostgreSQL is the durable source of application records, job documents, vectors, retry state and workflow progress. The active retrieval pipeline does not require Redis, a separate vector database or a paid embedding API.

## AI and retrieval pipeline

1. **Ingest:** fetch supported public employer sources with bounded requests, timeouts and source-level error handling. Normalize listings and retain original URLs and document fingerprints.
2. **Index:** detect new or changed documents and incrementally publish current evidence chunks. Unchanged documents can reuse valid embeddings.
3. **Embed locally:** use the pinned quantized `Xenova/all-MiniLM-L6-v2` model with Transformers.js and ONNX Runtime to generate normalized 384-dimensional vectors. The documented chunking configuration uses a 224-token budget with overlap.
4. **Retrieve:** combine PostgreSQL full-text search and exact pgvector cosine ranking through reciprocal rank fusion. Apply owner, freshness and hard search constraints before ranking.
5. **Assess:** evaluate role alignment, skills, experience, location and confirmed candidate facts. Keep semantic relevance distinct from mandatory eligibility conflicts.
6. **Ground:** expose employer evidence and original application links. Optional Groq evidence selection is validated against retrieved source references, with retrieval fallback when generation is unavailable or invalid.
7. **Prepare:** produce private editable drafts using available evidence and user-controlled drafting options.

`Compatible` means no known mandatory conflict in the current assessment; it does not certify every qualification. Unresolved requirements need verification, and the full employer description remains authoritative.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, CSS, Inter, Lucide icons |
| Backend | Node.js 24, Express, Prisma, node-postgres |
| Data | PostgreSQL, pgvector, 12 reviewed migrations |
| AI / NLP | Transformers.js, ONNX Runtime, quantized MiniLM, optional Groq |
| Retrieval | Full-text search, cosine similarity, reciprocal rank fusion |
| Discovery | Greenhouse, Lever, Ashby, SmartRecruiters and supported custom employer pages |
| Security | bcrypt, JWT, owner-scoped access, TLS, rate limits, SSRF defenses |
| Deployment | Multi-stage Docker, Render, Neon PostgreSQL |

## Engineering highlights

- **Evidence-first matching:** eligibility is evaluated separately from ranking, and ambiguous requirements are not automatically treated as satisfied.
- **Durable orchestration:** persisted runs and retry state support recovery without requiring another queue service.
- **Incremental RAG indexing:** fingerprint-based publication prevents stale evidence from silently entering current retrieval results.
- **Resource-conscious inference:** shared local model, bounded concurrency, on-demand indexing and foreground-priority inference admission. Production v4 warms the bundled model before accepting HTTP traffic.
- **Human-controlled preparation:** deterministic drafting, explicit optional AI actions, editable documents and separate application tracking.
- **Safe production evolution:** reviewed migrations, backup restoration rehearsal, original-data preservation checks and a schema-compatible fallback with v4 features disabled.

## Production release

**v4.0.0 — December 11, 2026**

| Release checkpoint | Recorded result |
| --- | --- |
| Backend, frontend, `main` and release tag | `e1341e8` |
| Production database migrations | 12/12 verified; five applied during v4 cutover |
| Original data preservation | All eight original tables preserved |
| Strict constrained-runtime acceptance | Two passes at 512 MiB RAM, 0.1 CPU and no swap; zero failed health samples in final runs |
| Authenticated production acceptance | Profile, resume, discovery, matching, deterministic preparation and linked tracker entry verified |
| Recurring automation | Disabled in production |
| Deployment controls | Auto-deploy off at release |

An observed production acceptance session recorded **5 compatible assessments, 17 needing verification and 41 unsuitable assessments**, plus one private preparation package linked to a shortlisted tracker entry. These are snapshot counts, not a benchmark of relevance accuracy or a guarantee of eligibility. No applications or recruiter messages were sent during acceptance.

[Live application](https://ghostapply-lrte.onrender.com/) · [Backend health](https://ghostapply-backend.onrender.com/health) · [Release source tag](https://github.com/Saurabh-Code88/GhostApply/tree/v4.0.0)

## Local development

Requires Node.js 24, npm and PostgreSQL with pgvector. Docker can provide a local database. Always use a separate development database, not production credentials.

```powershell
git clone https://github.com/Saurabh-Code88/GhostApply.git
cd GhostApply
# Set POSTGRES_PASSWORD privately in your shell first.
docker compose up -d postgres
```

Copy `backend/.env.example` to `backend/.env`. Configure a matching local `DATABASE_URL`, a strong random `JWT_SECRET`, `NODE_ENV=development`, the frontend origin and local embedding cache. Groq is optional. Review the v4 local activation instructions before enabling the agents; do not point the development launcher at production.

```powershell
# Backend terminal
cd backend
$env:ONNXRUNTIME_NODE_INSTALL_CUDA = 'skip'
npm ci
npm run db:generate
npm run db:migrate
node models/download.mjs .cache/models
npm run dev
```

```powershell
# Separate frontend terminal, from repository root
cd frontend
npm ci
npm run dev
```

Default development UI: `http://localhost:5173`. For the isolated v4 workflow environment, follow the repository's local release instructions and configuration templates. The separate v4 launcher has been used with the workflow-enabled local backend on port 3002 and frontend on port 5180.

```powershell
# From backend/, after configuring the isolated v4 environment
node src/scripts/localV4.mjs start --workflow
```

```powershell
# From frontend/
$env:VITE_API_URL = 'http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Never run `migrate reset` or `db push` against existing user data. Back up and verify restoration before upgrading an existing database.

## Verification

Run the repository's ordinary checks from the corresponding directories:

```powershell
# backend/
npm test
# frontend/
npm test
npm run build
```

The release includes focused frontend verification, disposable database migration rehearsals, production activation tests and constrained-runtime acceptance evidence. Historical local measurements are not Render latency guarantees or maximum-load benchmarks.

## Security and privacy

- Closed production registration, bcrypt password hashing and expiring JWT access tokens.
- Owner-scoped jobs, profiles, resumes, research, application packages and retrieval evidence.
- Exact allowed origins, parameterized queries, bounded uploads and requests, rate limits and public-source transport protections.
- Certificate-verified production database connections; startup checks migration integrity instead of automatically migrating.
- Optional AI features transmit the information needed for the requested operation. Ask AI sends the question and retrieved employer passages; selected resume evidence may be used by other drafting features only through explicit actions.
- Non-root production runtime with separate operator tooling for migrations. Private environment files, resume uploads, caches and backups must remain out of Git and Docker build contexts.

## Documentation

| Document | Purpose |
| --- | --- |
| [RAG architecture](docs/RAG_ARCHITECTURE.md) | Retrieval and indexing foundations |
| [Premium Frontend V2](docs/PREMIUM_FRONTEND_V2.md) | Design system and UI validation |
| [Production v4 acceptance](docs/PRODUCTION_V4_RELEASE_ACCEPTANCE.md) | Migration, activation and runtime acceptance history |
| [Rollback compatibility](docs/V4_ROLLBACK_COMPATIBILITY.json) | Tested schema-aware fallback |
| [Render runbook](docs/RENDER.md) | Deployment foundations and historical setup |
| [Runtime security](docs/RUNTIME_SECURITY.md) | Security decisions and known advisory exceptions |

For production rollback, retain the schema-aware v4 backend and disable v4 activation and all agent flags. Do not deploy the old v3 binary against the expanded schema or downgrade the migration ledger.

## Current limitations and roadmap

- **Discovery coverage:** searches use a bounded catalog and supported sources; unrestricted internet-wide job discovery is not implemented. Broader permitted source discovery and automatic batch traversal are planned.
- **Matching quality:** role relevance and qualification extraction can miss details. Review the complete employer description; compatibility is not hiring probability.
- **AI drafting:** deterministic preparation was verified in production; optional AI drafting was not exercised in v4 acceptance.
- **Runtime:** free-tier hosting can sleep, restart or impose quotas. The local constrained-runtime tests do not establish continuous availability or unlimited scale.
- **Future work:** improve early-career yield, qualification completeness and direct resolution of eligibility uncertainty.

---

<div align="center">

**Built by [Saurabh Pramanik](https://github.com/Saurabh-Code88)**

Evidence first. Applications stay in your hands.

</div>
