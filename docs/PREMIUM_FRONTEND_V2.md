# GhostApply Premium Frontend V2

## Scope and handoff

Frontend-only refinement, ready for personal visual review. Discovery expansion, matching changes, backend architecture, database migrations, infrastructure validation and deployment were frozen for this pass. No application, outreach, push or merge was performed.

The prior local recovery checkpoint remains `58d2f3f`. The matching ontology, seniority gates, experience interpretation and eligibility decisions are unchanged. Eight recovery/backend file hashes and the private account snapshot hash were compared with the baseline: unchanged. No screenshot or interaction request was forwarded as a write to the backend.

## Audit of the actual rendered interface

All ten workspaces were inspected in the running React application: Home, Discover, For You, Profile, Research, Applications, Tracker, Daily Review, AI Assistant and Sources & watchlist.

The shared browser was signed out. Private workspace captures use an existing read-only export of actual local account responses, not invented jobs or a valid manufactured session. All API traffic is intercepted in a separate headless browser; external requests are blocked. The shared signed-out browser remains available for normal sign-in.

Before refinement, important metadata was frequently 10–11px, descriptions 13px and Home job titles 15px. The audit found inconsistent CSS import precedence, low-contrast secondary copy, oversized vertical gaps, inaccessible source/selection density, nested Research/Application lists and long notification/source panels.

The after captures show the same saved account opportunities and confirmed facts. No new live job availability claim is made by these screenshots.

## Design tokens

Authoritative tokens: [tokens.css](../frontend/src/styles/tokens.css). The premium component layer is [premium.css](../frontend/src/styles/premium.css). Existing styles load first through one explicit import order; tokens and the premium layer resolve the cascade last.

| Token / purpose | Dark | Light |
| --- | --- | --- |
| Canvas | #101114 | #F4F5F7 |
| Surface | #191B20 | #FFFFFF |
| Elevated surface | #24262D | #EEF0F5 |
| Border | #343741 | #D6DBE5 |
| Primary text | #F4F4F5 | #1B1D29 |
| Secondary text | #BDC2CE | #4F596C |
| Muted metadata | #9DA6B7 | #626D80 |
| Accent text | #C1A8FF | #6940B4 |
| Primary button | #B69AF5 | #7045BB |
| Success | #72E6A1 | #136539 |
| Verification / warning | #F5CE82 | #875011 |
| Conflict / error | #FFAFBD | #AE2C49 |

- Self-hosted variable Inter, system UI fallback, no runtime font-service dependency. Font license: [SIL Open Font License](../frontend/src/assets/fonts/OFL.txt); upstream [Inter](https://rsms.me/inter/).
- Body 15px; long employer descriptions and document editing 16px; job titles 18px; meaningful metadata 13–14px; primary headings 28px mobile to 34px desktop. Line heights are generally 1.5–1.8.
- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40px. Standard surface radii 6, 10 and 14px.
- Borders communicate structure. Shadows are reserved for raised controls, menus and overlays. No decorative glowing panels or heavy gradients.
- Motion tokens: 130 / 200 / 280ms. Page, drawer, filter and disclosure transitions are short and purposeful. Reduced-motion disables animations and smooth scrolling.
- Dark is the initial preference. Theme selection persists locally; system resolution is supported by the provider. The header offers explicit dark/light switching.

## Shell and workspace patterns

### Navigation

The sidebar is 216px expanded and 72px collapsed. Primary job-search tasks are separated from secondary tools. A compact header contains breadcrumbs, global command search, theme switching, real workflow notifications and the profile menu. At tablet/mobile widths navigation becomes a keyboard-operable native dialog.

Ctrl/Cmd+K opens the command palette. Arrow keys and Enter navigate. Searching for a job term opens the existing saved-job search; it never silently starts external discovery. Escape closes dialogs. Focus and the feed's scroll position are preserved when inspecting opportunities.

### Home, Discover and For You

Home prioritizes actual compatible opportunities, direct preparation/application actions, pending saved leads, activity and recorded reminders. Empty activity is explained without zero-valued KPI tiles. A desktop two-column opportunity grid uses available width without shrinking job titles.

Discover keeps the existing query-driven discovery visible, with suggestions, owner-scoped recent queries in session storage and honest backend-driven status. Saved-job keyword/strict metadata filters remain separate from the live discovery action. Existing source coverage is secondary; technical source management lives in Sources & watchlist.

List/grid presentation is persistent. Lists use a dense reading column and action rail on wide screens; mobile stacks controls. Result counts come from existing API totals. For You shows Compatible, Needs verification, Saved shortlist and Not suitable counts from the existing category endpoints. Uncertain and unsuitable assessments are not promoted into the default compatible feed.

### Reusable opportunity card and detail drawer

[JobCard](../frontend/src/components/JobCard.jsx) supports real company identity, readable title, location, recorded experience/career/employment metadata, backend eligibility, matching skills, concise alignment, dates when supplied, save/dismiss, original Apply links and Prepare actions.

No missing metadata is invented. Recommended match summaries do not always contain a publication or discovery timestamp, so the card omits an unsupported date; full stored details show recorded dates. Internal scores are available only inside expandable evidence.

[JobDetailDrawer](../frontend/src/components/JobDetailDrawer.jsx) reads full stored job descriptions using the existing jobs endpoint. Opening it never runs discovery or matching. The drawer has one scrolling reading area, section navigation and sticky save/prepare/original-application controls. Mandatory/preferred passages, unknowns, conflicts and scoring come from the saved backend assessment.

### Profile

Confirmed facts, search preferences and resume upload have separate tabs. Tag inputs replace comma-separated lists. Internship availability displays the saved fact separately from the draft control. Preference/availability conflicts use the existing pure conflict check.

Candidate facts require changed values plus explicit confirmation before Save is enabled. Profile drafts warn before navigation or sign-out and on browser exit. Keeping edits or discarding the draft does not alter saved facts. Field-specific validation, save feedback and real pending upload feedback are present; upload does not show an invented percentage.

### Other workspaces

Research and Applications use a searchable saved-opportunity drawer instead of a clipped list. Existing research sources, document tabs, draft editing, text preview, copy/export and explicit review controls remain. Original resumes and edits are not overwritten by navigation.

Tracker retains Kanban/list, notes, dates, timeline and package access. Daily Review shows actual stages and a compact, expandable recent activity list. Recurring automation remains explicit and opt-in.

AI Assistant retains separate Search and Ask AI actions, optional resume personalization, evidence and source references. No unsupported chat or generation capability was added.

Sources retain detection, catalog/import, validation, selection batches and hunts. Existing company cards paginate and support local filtering. Starter catalog selection is searchable/paginated with normal-sized checkboxes. No providers were added.

## Request and rate-limit handling

Existing owner-scoped read coordination, concurrent GET deduplication, mutation invalidation, terminal-run polling stops and Retry-After cooldowns are retained. No authentication, CORS origin or backend security limit was weakened. The category counts share cached GETs. Browser navigation was verified without background mutation or automatic retry storms.

Focused tests explicitly cover cancellation under StrictMode, stale cache invalidation, account isolation, read/mutation/export cooldowns and candidate-fact preservation. Authenticated live rate-limit behavior was not claimed from the intercepted screenshot session.

## Focused validation

- 14 focused frontend unit tests passed.
- Dark: 19 browser acceptance checks passed; 50 workspace/viewport combinations; no JavaScript page errors.
- Light: 19 browser acceptance checks passed; 50 workspace/viewport combinations; no JavaScript page errors.
- Inspected 1920×1080, 1440×900, 1280×720, 820×1180 and 390×844.
- No unintended horizontal overflow or nested page-list scrolling in the checked layouts. Textarea editing and the single modal reading region intentionally scroll.
- Verified theme reload persistence, sidebar collapse, command navigation/search, real category counts, grid/list switching, uncertainty separation, source pagination, full descriptions, direct application links, sticky drawer actions, Escape/focus/scroll behavior, profile consent/draft protection, searchable saved selection, pending-request skeletons and normal/reduced motion.
- Notification mark-read was tested only against an isolated in-memory API contract; no real notification was changed.
- Frontend production build passed. No unrelated backend test suites ran.

Reproduce the narrow checks from the repository root:

~~~powershell
cd frontend
node --test test/uiPreferences.test.js test/jobDetails.test.js test/readCoordinator.test.js test/documentEdits.test.js
npm run build

# Requires the existing private read-only snapshot and cached backend Playwright.
# All API calls are intercepted. Nothing is written to the account.
node test/premium.browser.mjs dark ../backend/.cache/product-ui/real-data.json
node test/premium.browser.mjs light ../backend/.cache/product-ui/real-data.json
~~~

## Screenshots

The sibling `UI Premium V2 Screenshots/index.html` is the local before/after gallery. It contains all ten workspaces at desktop/mobile sizes, both after themes, list/grid cards, detail and description drawers, notifications, profile tabs, the draft-warning dialog, selection, active filters and real pending-request skeletons.

Before screenshots represent the previously available dark interface; a nonexistent previous light theme was not fabricated. Desktop/mobile captures are full-page for inspection; open modal captures use the actual viewport.

## Local startup

The local application remains running at <http://127.0.0.1:5180/> with the existing API on port 3002. Sign in normally with the existing local account.

If the processes have been stopped, keep the existing local database running, then use two PowerShell terminals from the repository root. Do not start duplicate listeners, change production configuration or run migrations.

~~~powershell
# Terminal 1
cd backend
node src/scripts/localV4.mjs start --workflow
~~~

~~~powershell
# Terminal 2
cd frontend
$env:VITE_API_URL = 'http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
~~~

## Remaining limitations / visual-review boundary

- The shared browser is signed out. Account workspace screenshots are read-only snapshot rendering, not authenticated live end-to-end verification.
- The saved snapshot contains no research records, application packages or tracker entries. Their real empty states are shown; no fake drafts, interviews or applications were inserted for screenshots. Existing document-edit preservation has focused unit coverage.
- No live discovery, matching, AI generation, resume upload, profile save, source validation or application submission was invoked during this frozen frontend pass. Those controls retain existing API contracts, but their external execution was deliberately not exercised.
- The editor provides a readable text preview, not a newly invented PDF renderer. Existing export functionality is preserved.
- Recent discovery queries are local to the account's browser session, not synchronized history.

Frontend implementation stops here for the user's visual approval.
