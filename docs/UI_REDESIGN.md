# Local product redesign

## Run the existing isolated local application

From the repository root, open two PowerShell terminals. Keep the existing local database running; no migrations, production configuration or deployment are needed.

Backend:

```powershell
cd backend
node src/scripts/localV4.mjs start --workflow
```

Frontend:

```powershell
cd frontend
$env:VITE_API_URL = 'http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Open <http://127.0.0.1:5180/> and sign in with your existing local account. The backend launcher uses the existing ignored local v4 configuration and enforces loopback isolation. Do not substitute production credentials. Recurring automation remains opt-in.

## Product changes

- Primary navigation: Home, Discover, For You, Applications, AI Assistant and Profile. Research, Tracker, Daily Review and Sources & watchlist remain available in secondary navigation.
- Home foregrounds actual compatible recommendations, application activity, recorded reminders and real workflow state. Onboarding appears for accounts without a saved resume.
- Discover exposes the existing query-driven public-source discovery. Compatible recommendations are the initial feed; all discoveries and first-discovered-today views retain strict saved-job filters. Source setup, imports and provider validation live in Sources & watchlist.
- For You separates compatible, uncertain, unsuitable, saved and detailed assessment views. Opportunity drawers explain skills, experience, source inspections and eligibility evidence. Numeric scoring is expandable and cannot override backend eligibility.
- Profile unifies confirmed facts, searchable tag-style preferences and resume upload. Internship availability is prominent. A preference/availability conflict warns without modifying facts. Changed facts require explicit confirmation and save.
- Application documents have keyboard-operable tabs, preserve in-progress edits across workspace navigation, save changed documents together, and warn before discarding a package's unsaved work. Existing resume exports, original evidence and reset confirmation remain.
- Tracker retains Kanban/list views, notes, dates and timelines. Workflow stages display real state. AI retains separate explicit Search and Ask actions and optional resume personalization.
- Lucide icons, focus states, keyboard command palette (Ctrl/Cmd+K), modal drawers, skeletons, purposeful CSS motion and reduced-motion support are implemented.

## Rate-limit behavior

The client shares concurrent GETs, scopes caches to the signed-in token, invalidates reads after writes and clears private cached reads on logout. Resume metadata and candidate facts are cached for the existing 15-minute resume-route budget; explicit saves/uploads invalidate them. Settings are no longer fetched on every workflow polling tick. Polling stops on terminal runs.

Both read and explicit mutation requests honor an endpoint's `Retry-After` cooldown. Mutations and provider calls are never automatically retried. The API exposes only the `Retry-After` response header to existing allowed origins; origins, authentication, request limits and permitted methods were not relaxed.

## Matching and discovery preservation

The reviewed recovery implementation is checkpointed locally at `58d2f3f` before this redesign. Its semantic role classification, seniority gates, owner isolation, confirmed-fact model, embedding model and existing scoring weights are retained. The redesign remains reviewable in the local working tree; nothing was pushed or merged.

A narrow evidence-parser correction recognizes question-form qualification headings and resets section scope at generic notes headings. This prevents internship duration clauses from disappearing into responsibility text. The scoring version is advanced so older assessments remain distinguishable. No title-specific exceptions or candidate-fact edits were introduced.

Three additional catalog entries were verified through their actual public ATS feeds. Eight additional opportunities were saved as conditional leads, not promoted to confirmed suitability. A stale search-indexed internship absent from the current feed was not imported. An employer's CGPA requirement was not relaxed to increase the count.

## Focused verification and screenshots

```powershell
# Frontend: request coordination, cooldown and profile-conflict checks
cd frontend
node --test test/readCoordinator.test.js test/documentEdits.test.js test/presentation.test.js test/huntProgress.test.js
npm run build

# Backend: only modified evidence behavior and recovery regressions
cd ../backend
node --test test/eligibilityNotes.test.js test/matchingRecovery.test.js test/eligibilityCorrectness.test.js
node --test --test-name-pattern='CORS, headers' test/foundation.test.js
```

Before/after desktop images and after mobile/tablet images are in the sibling `UI Redesign Screenshots` directory. Additional captures show preferences, verification leads, source management and an evidence drawer.

The shared browser tab was signed out. Workspace screenshots and browser interaction checks therefore render the functional local React application with an isolated, read-only snapshot of the actual local account responses. They are not fabricated opportunities or static mockups, and are not a claim of authenticated end-to-end verification. No valid session token is manufactured and no screenshot-harness mutation is forwarded to the backend. Actual discovery, indexing, matching, saved flags and preservation hashes were checked against the isolated local database separately.

No production access, deployment, migration, automated application, outreach, push or merge was performed.
