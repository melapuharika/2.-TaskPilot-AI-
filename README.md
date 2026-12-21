# TaskPilot AI

**An AI-assisted sprint, task, and team intelligence dashboard built with React, TypeScript, Vite, and Vanilla CSS design tokens — architected for safe, read-only Atlassian Jira / Forge integration.**

[Screenshots](#screenshots-demo-mode-sample-data) · [60-Second Demo Walkthrough](#60-second-guided-demo-walkthrough) · [Architecture](docs/ARCHITECTURE.md) · [Jira & Forge Setup Checklist](docs/JIRA_FORGE_SETUP.md) · [Testing](#testing--quality-highlights)

> **Current Status:** Running **100% locally in Demo Mode** using isolated sample data (`src/data/mockData.ts`). **Live Jira/Forge integration is not yet registered, deployed, or verified against a live Jira site.** Pinned Forge SDKs (`@forge/api@8.6.1`, `@forge/resolver@2.0.2`, `@forge/bridge@7.5.1`), the live `src/index.ts` handler, iframe-only `@forge/bridge` bootstrap, `manual@2026` backend bundling, and strict Jira/Demo runtime isolation are implemented locally and tested with mocked transports only — **no external or paid AI APIs are connected.**

---

## Problem & Solution

- **Problem:** Small engineering teams often miss hidden sprint risks — overdue or stalled tasks, explicit blockers, overloaded teammates, and unsafe spreadsheet exports — until standup or sprint review is already late.
- **Solution:** **TaskPilot AI** brings sprint health, workload visibility, an advisory **Team Attention Radar**, deterministic local AI summaries/reports, and formula-safe CSV export into one clean SaaS dashboard — while isolating sample data behind a clean async contract ready for future read-only Jira Cloud integration.

---

## Screenshots (Demo Mode Sample Data)

> *All screenshots below show isolated **Demo Mode sample data** (fictional names and tasks) captured locally on `http://localhost:5173/` — **not live Jira data**.*

| Overview — Light Theme | Overview — Dark Theme |
| --- | --- |
| ![Overview dashboard in Light Theme (Demo Mode sample data)](docs/screenshots/overview-light.png) | ![Overview dashboard in Dark Theme (Demo Mode sample data)](docs/screenshots/overview-dark.png) |
| *KPIs, velocity trend, status donut, and advisory Team Attention Radar.* | *Global light/dark theme switching powered by CSS design tokens.* |

| My Tasks — List View | Team Insights — Workload & Balance |
| --- | --- |
| ![My Tasks list view with search, filters, and status dropdowns (Demo Mode sample data)](docs/screenshots/my-tasks-list.png) | ![Team Insights workload distribution bars and dynamic recommendations (Demo Mode sample data)](docs/screenshots/team-insights.png) |
| *Search, combined filters, List/Kanban views, and local status editing.* | *Capacity utilization bars, focus scores, and dynamic helper suggestions.* |

**AI Assistant (100% Local Rule-Based Copilot — Zero Paid APIs)**

![AI Assistant showing local quick prompts and architecture note (Demo Mode sample data)](docs/screenshots/ai-assistant.png)

---

## Key Features Across All 6 Pages

1. **Overview** — Sprint completion KPIs, story-point progress, risk/blocked counts, dynamic sprint velocity bar chart, task status donut chart, live advisory **Team Attention Radar**, AI sprint highlights, recent activity, and upcoming deadlines table.
2. **My Tasks** — Search (`key`, `title`, `category`), status and priority filters with empty-state `Clear Filters`, **List** and **Kanban Board** views, task detail modal (keyboard `Enter` / `Space` / `Escape` support), local status updates, and collision-safe Demo task creation with strict `storyPoints` validation and `Unassigned` handling.
3. **Team Insights** — Team roster cards, workload distribution bars, focus scores, capacity alerts, dynamic rebalance helper recommendations (computed from valid open capacity hours only), and Team Capacity Radar.
4. **AI Assistant** — Interactive local copilot powered by deterministic, rule-based engines (**zero external LLMs or API keys**) with 9 Quick Prompts:
   - Task summaries (`Summarize TP-108`)
   - Advisory priority suggestions (`Suggest task priorities`)
   - Sprint insights & workload recommendations (`Sprint insights and workload recommendations`)
   - Daily standup & progress reports (`Generate daily standup and progress report`)
   - Plus sprint snapshots, overload checks, risk/blocker lists, standup drafts, and architecture guidance.
   - Chat history persists while navigating between pages; `Reset Chat` clears back to the welcome message.
5. **Reports** — Dynamic velocity overview, completion-by-category breakdown, saved report templates table, and browser-based **CSV export** with **OWASP spreadsheet formula-injection protection** (`=`, `+`, `-`, `@`, tab, CR neutralized).
6. **Settings** — Local workspace profile and notification preview toggles, **Light / Dark theme** switching via CSS design tokens, and a **Demo Mode vs. Jira Mode (Not Connected · Read-Only)** preview switcher.

---

## 60-Second Guided Demo Walkthrough

Want to explore the highlights quickly after running `npm run dev`?

1. **Check Sprint Health (`Overview`)** — Note the `Demo Mode – Not Connected to Jira` badge, sprint KPIs (`40%` task completion vs. separate historical velocity trend), and the advisory **Team Attention Radar**.
2. **Watch Live Risk Updates (`My Tasks → Overview`)** — In **My Tasks**, change **`TP-108`** from *In Review* to *Done*. Return to **Overview** and see the Attention Radar drop `TP-108`'s blocked/overdue signals immediately. *(Click **Refresh** in the top bar anytime to reset Demo Mode back to the original 10 tasks.)*
3. **Generate a Local AI Report (`AI Assistant`)** — Click **`Generate daily standup and progress report`** (or `Summarize TP-108` / `Suggest task priorities`) to see deterministic, grounded reports generated with zero external API calls.
4. **Export Formula-Safe CSV (`Reports`)** — Filter by category and click **Export CSV**. Values starting with `=`, `+`, `-`, `@`, tab, or CR are neutralized automatically before download.
5. **Preview Dark Mode & Read-Only Jira Mode (`Settings`)** — Toggle **Dark Theme**, then switch Workspace Mode to **Jira Mode (Not Connected · Read-Only)** to verify how TaskPilot AI avoids displaying fake Jira data when disconnected.

---

## Security & Read-Only Design

- **Zero secrets / zero external egress in app source:** No API keys, tokens, credentials, `fetch()`, `axios`, external AI SDKs, `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `innerHTML`, or `eval()` exist in TaskPilot AI's source files (`src/` or `backend/src/`).
- **Strict Jira read-only design:** Only `GET /rest/api/3/field` and `POST /rest/api/3/search/jql` are allowed in `backend/src/forgeRouteAllowlist.ts`. Write methods (`PUT`, `PATCH`, `DELETE`, issue creation/transitions/comments) are rejected before reaching transport, `forgeBridgeBootstrap.ts` allows only `getDashboardData`, and `createJiraDataSource` returns a frozen object with zero write methods.
- **Fail-closed Jira context & runtime isolation (Phases 9D–12C):** `backend/src/forgeEntry.ts` requires a valid `req.context.extension.project.key` and fails closed with `INVALID_CONTEXT` (0 Jira transport calls) when context is missing, malformed, or incomplete. `src/services/runtimeState.ts` prevents Demo Mode fallback during any initial, refresh, or timeout error, disables mode switching during Jira sessions, clears verified sync/pagination state on failure, and keeps `connected: false` unless a `'forge-live'` source receives a validated response.
- **Input & output safety:** Shared `PROJECT_KEY_PATTERN` validates project keys before calling `invoke`, upstream error bodies are discarded, timeout/network exceptions are sanitized, CSV exports neutralize formula injection, and `ErrorBoundary` hides raw stack traces.
- **Honest data handling:** Unavailable Jira fields (`capacityHours`, `assignedHours`, `focusScore`, `velocity`, `activity`, `aiInsights`, `reports`) remain `null` or `[]` — never fabricated from Demo Mode.
- **Known dependency advisory (`GHSA-c8x8-7fp4-3x9w`):** `npm audit` reports `5` high-severity transitive findings (`0` critical) all propagated from `prosemirror-view <1.42.3` (paste-XSS, `CWE-79`) inside `@forge/bridge@7.5.1 → @atlaskit/adf-schema`. TaskPilot AI does **not** render any ProseMirror editor and lazy-loads `@forge/bridge` only inside Jira iframes. Do **not** run `npm audit fix --force` (which proposes a breaking downgrade to `@forge/bridge@5.8.0`); monitor Atlassian for an upstream patch.

---

## Architecture Snapshot

UI pages load data asynchronously through `serviceFactory.ts → TaskPilotDataSource` and the isolated runtime controller (`src/services/runtimeState.ts`), keeping the React frontend completely decoupled from data sources. Today `demoService.ts` is the active working mode.

For Forge Custom UI hosting (not yet registered or deployed), `src/main.tsx` calls `src/services/forgeBridgeBootstrap.ts`, which returns `null` in standalone browser tabs (keeping Demo Mode identical with zero `@forge/bridge` download) and lazily imports `@forge/bridge@7.5.1` inside embedded iframes with safe timeouts and strict read-only invocation. On the backend, `src/index.ts` wires `@forge/api@8.6.1` and `@forge/resolver@2.0.2` into the fail-closed `backend/src/forgeEntry.ts` factory and 6-layer read-only Jira stack (`jiraDataSource → jiraService → resolverHandlers → dashboardService → forgeJiraClient → forgeRouteAllowlist`). `scripts/build-forge.mjs` bundles the backend with `esbuild` as CommonJS into `backend/dist/index.js` (`app.package.bundler: manual@2026`), completely separate from Vite's frontend output in `dist/`.

Read the full walkthrough and Mermaid diagram in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

---

## Tech Stack

- **Frontend:** React 18, TypeScript 5.7 (strict mode), Vite 6 (`base: './'` for Forge Custom UI compatibility), lazy `@forge/bridge@7.5.1` inside iframes only
- **Styling:** Vanilla CSS with reusable design tokens (`tokens.css`, `global.css`, `layout.css`) and light/dark theme support
- **Icons & Charts:** `lucide-react` icons + lightweight zero-dependency SVG/CSS charts
- **Testing:** Node.js built-in test runner (`node --test tests/*.test.ts`)
- **Forge Backend & Bundling:** `@forge/api@8.6.1`, `@forge/resolver@2.0.2`, strict DOM-free TypeScript (`backend/tsconfig.json` and `tsconfig.handler.json` covering `src/index.ts`), bundled to CommonJS (`backend/dist/index.js`) via `esbuild` (`scripts/build-forge.mjs`, `manual@2026`)

---

## Prerequisites & Getting Started

- **Node.js** with built-in test runner and native TypeScript type-stripping support (verified locally with Node.js `v26.15.1`)
- **npm** (verified locally with `11.21.3`)

No Atlassian account, Forge CLI, Docker, database, or API keys are required to run this project.

```bash
# 1. Clone the repository (note: repository is currently Private)
git clone https://github.com/melapuharika/2.-TaskPilot-AI-.git
cd 2.-TaskPilot-AI-

# 2. Install dependencies
npm install

# 3. Start the local development server (default: http://localhost:5173/)
npm run dev
```

---

## Available Scripts & Checks

Verified against `package.json`:

| Command | What It Does |
| --- | --- |
| `npm run dev` | Starts the Vite development server |
| `npm run build` | Runs `tsc --noEmit` (frontend strict check) followed by `vite build` into `dist/` |
| `npm run build:forge` | Bundles `src/index.ts` → `backend/dist/index.js` (CommonJS, Node 26) via `scripts/build-forge.mjs` (`manual@2026`) |
| `npm run typecheck` | Runs the frontend TypeScript strict check (`tsc --noEmit`) |
| `npx tsc -p backend/tsconfig.json --noEmit` | Runs the backend TypeScript strict check (ES2022, no DOM) |
| `npx tsc -p tsconfig.handler.json --noEmit` | Runs the strict, DOM-free TypeScript check for `src/index.ts` (including `@forge/api` & `@forge/resolver`) |
| `npm test` | Runs all `30` unit and integration test files via `node --test tests/*.test.ts` |
| `npm run preview` | Serves the built `dist/` bundle locally for preview |

---

## Testing & Quality Highlights

The automated test suite uses Node's built-in test runner with **zero extra test dependencies**:

- **30 test files** in `tests/`
- **160 passing tests** (verified in Phase 12C/12E, `0` failed, `0` skipped)
- **Strict TypeScript:** frontend (`tsconfig.json`), backend (`backend/tsconfig.json`), and root handler (`tsconfig.handler.json`) all pass with `0` errors
- **Dual Builds & Separation:** `npm run build` (`dist/` Custom UI with lazy `@forge/bridge` chunk, zero TaskPilot server-code leaks) and `npm run build:forge` (`backend/dist/index.js`, CommonJS, Node built-in externals only) both pass cleanly
- **Live Browser QA (Phase 5 Step 5.3 & Phase 9F):** verified all 6 pages, task creation/validation, keyboard `Space`/`Enter`/`Escape`, live Attention Radar updates, all 9 AI prompts, CSV export download, Jira Mode disconnected read-only state, Light/Dark themes, and responsive layouts with `0` console errors and `0` failed local requests.
- **Test coverage areas:**
  - Team Attention Radar rules and UI/demo integration
  - Local AI engines (task summary, priority suggestion, sprint insights, standup report)
  - CSV formula-injection escaping, quoting, filename sanitization, and collision-safe task keys
  - Demo data consistency, `serviceFactory`, and getter immutability
  - Shared workload validation helpers (`NaN`, `Infinity`, negative/null hours)
  - `MyTasksPage` `readOnly` mode vs. default editable Demo Mode SSR rendering (`tests/myTasksReadOnly.test.ts`)
  - Forge bridge & handler verification: `forgeBridgeBootstrap.test.ts` (standalone vs. iframe, timeout, fail-closed retry), `forgeLiveHandler.test.ts` (real `@forge/resolver` & `@forge/api` `route` objects), `forgeBundleSmoke.test.ts` (CommonJS `backend/dist/index.js` smoke test), `runtimeIsolation.test.ts`, `forgeEntryAndRuntime.test.ts`, `offlineIntegrationImprovements.test.ts` (`syncState`, `PaginationState`, `getNextPageOptions`, timeout sanitization)
  - Offline Jira mapper, project-key validation contract, backend dashboard service, Forge adapter, resolver envelopes, route allowlist, Jira `DataSource` adapter, and a **full 6-layer end-to-end mocked integration chain**

---

## Project Structure

```text
taskpilot-ai/
├── backend/                       # Read-only backend logic & manual Forge bundle output
│   ├── dist/                      # Gitignored esbuild CJS output (`index.js` + `package.json`)
│   ├── tsconfig.json              # Strict ES2022 config (no DOM)
│   └── src/
│       ├── dashboardService.ts    # Field discovery, pagination, error mapping, Radar
│       ├── forgeEntry.ts          # Fail-closed, dependency-injected Forge resolver entry builder
│       ├── forgeJiraClient.ts     # Injectable requestJira wrapper (read-only endpoints)
│       ├── forgeRouteAllowlist.ts # Exact-match allowlist -> pre-built Forge Route table
│       ├── jiraClient.ts          # Read-only JiraClient interface & safe error class
│       ├── resolverHandlers.ts    # Sanitized ResolverResult<T> envelopes
│       └── validation.ts          # Delegates projectKey to shared src/utils/projectKey.ts
├── docs/
│   ├── screenshots/               # 5 clean Demo Mode screenshots (sample data)
│   ├── ARCHITECTURE.md            # Beginner-friendly architecture guide & diagram
│   └── JIRA_FORGE_SETUP.md        # Prerequisites checklist for future Jira/Forge setup
├── scripts/
│   └── build-forge.mjs            # Manual `manual@2026` esbuild backend bundler (Node 26 CJS)
├── src/
│   ├── App.tsx                    # Shell, navigation, async loading, Refresh, Demo edits, Jira isolation
│   ├── index.ts                   # Live Forge `handler` export (checked via tsconfig.handler.json)
│   ├── main.tsx                   # Entry point (ErrorBoundary + iframe-only Forge bridge bootstrap)
│   ├── components/                # AsyncState, AttentionRadarPanel, Charts, ErrorBoundary, Sidebar, StatusBadge, TopBar
│   ├── data/                      # Isolated fake Demo Mode dataset (mockData.ts)
│   ├── pages/                     # Overview, MyTasks, TeamInsights, AIAssistant, Reports, Settings
│   ├── services/                  # DataSource contract, factory, demoService, forgeBridge*, runtimeState, Jira modules, AI engines
│   ├── styles/                    # tokens.css, global.css, layout.css
│   ├── types/                     # Shared TypeScript interfaces (`IntegrationSyncState`, `PaginationState`, etc.)
│   └── utils/                     # csv.ts, taskKey.ts, workload.ts, projectKey.ts
├── tests/                         # 30 Node built-in test files (160 passing tests)
├── index.html
├── manifest.yml                   # Minimal `jira:projectPage` draft (`manual@2026`; `app.id` pending `forge register`)
├── package.json
├── package-lock.json
├── tsconfig.json                  # Frontend strict check (excludes src/index.ts)
├── tsconfig.handler.json          # Strict ES2022 check for root src/index.ts (no DOM)
└── vite.config.ts                 # Configured with base: './' for Custom UI compatibility
```

---

## Current Project Status & Roadmap

### Completed
- [x] Responsive 6-page React + TypeScript + Vite dashboard with Light/Dark design tokens
- [x] Async `TaskPilotDataSource` layer separating UI from Demo Mode sample data
- [x] Advisory Team Attention Radar (`overdue`, `approaching`, `stale`, `blocked`, `overload`)
- [x] 4 local deterministic AI engines (zero external AI APIs or costs)
- [x] OWASP CSV formula-injection protection & collision-safe Demo task key generation
- [x] Offline 6-layer read-only Jira/Forge architecture & mocked end-to-end tests
- [x] `MyTasksPage` `readOnly` prop implemented and tested (hides `New Task` and status editing while keeping view, search, and filters)
- [x] Offline Forge bridge preparation (`src/services/forgeBridge.ts`), fail-closed Forge entry (`backend/src/forgeEntry.ts`, `INVALID_CONTEXT`), and strict Jira/Demo runtime isolation (`src/services/runtimeState.ts`)
- [x] Pinned Forge SDKs installed (`@forge/api@8.6.1`, `@forge/resolver@2.0.2`, `@forge/bridge@7.5.1`), live `handler` export in `src/index.ts`, iframe-only lazy bridge bootstrap in `src/main.tsx` / `forgeBridgeBootstrap.ts`, and `manual@2026` bundling via `scripts/build-forge.mjs` → `backend/dist/index.js`
- [x] Honest sync-state model (`IntegrationSyncState`), `PaginationState` / `getNextPageOptions()`, and sanitized `BridgeTimeoutError` handling (`30` test files / `160` passing tests)
- [x] Local documentation, `.gitignore`, and private GitHub repository backup

### Remaining Steps for Live Jira Integration (Requires Approval & Registration)
- [ ] Review Forge pricing/terms in your Atlassian Developer Space and run `forge register` interactively to populate `app.id` in `manifest.yml`
- [ ] Run `forge lint` to confirm Forge CLI validates the registered manifest and `manual@2026` bundle end to end
- [ ] Run `forge deploy -e development` and `forge install -e development` on a single non-production test Jira project
- [ ] Verify live `GET /rest/api/3/field`, `POST /rest/api/3/search/jql`, custom-field discovery, and `jira:projectPage` context; then opt in `sourceKind: 'forge-live'` only after live verification
- [ ] Wire pagination/truncation UI controls using the existing `PaginationState` / `getNextPageOptions()` helpers
- [ ] Track upstream fix for transitive advisory `GHSA-c8x8-7fp4-3x9w` (`prosemirror-view <1.42.3` via `@forge/bridge@7.5.1`)
- [ ] Optional polish: full modal Tab focus trap, `id`/`name` on table status `<select>` controls, Demo Refresh confirmation banner, column sorting in My Tasks, and updating legacy `"Phase 2"` UI labels

---

## Known Limitations

- **Not production-ready or live-connected to Jira:** Demo Mode is working locally; live Jira/Forge integration is **not registered, deployed, or verified against a real Jira site**.
- **Demo Mode edits are in-memory only:** Creating tasks or changing statuses resets when clicking the TopBar Refresh button (no confirmation banner yet) or reloading the browser.
- **Missing `updatedAt` in Demo dataset:** `DEMO_TASKS` has `0/10` tasks with `updatedAt`, so stale-task detection is honestly flagged as partial/skipped in the generated reports.
- **Pagination UI not wired yet:** `jiraService.ts` and `jiraDataSource.ts` preserve `PaginationState` (`truncated`, `nextPageToken`, `requestedLimit`, `loadedCount`) and `getNextPageOptions()`, while the UI currently displays page 1 only.
- **Known transitive dependency advisory (`GHSA-c8x8-7fp4-3x9w`):** `5` high-severity transitive findings (`0` critical) originate from `prosemirror-view <1.42.3` under `@forge/bridge@7.5.1`; TaskPilot AI does not render ProseMirror. Avoid `npm audit fix --force` (breaking downgrade to `@forge/bridge@5.8.0`).
- **No automated DOM interaction test runner:** SSR rendering of `MyTasksPage` (`readOnly` vs. editable) is covered by `tests/myTasksReadOnly.test.ts`; interactive browser behavior is checked via strict TypeScript plus manual/live browser QA.
- **Minor accessibility/responsive polish items:** Modals support `Escape`, initial focus, and trigger restoration without a full Tab focus trap; some per-row `<select>` controls use `aria-label` without `id`/`name`; minor heading/key wrapping occurs at `390px`.

---

## Documentation & License

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Beginner-friendly architecture guide and Mermaid diagram
- **[docs/JIRA_FORGE_SETUP.md](docs/JIRA_FORGE_SETUP.md)** — Future Atlassian Jira & Forge prerequisites checklist
- **License:** No open-source license has been selected yet (all rights reserved; repository is currently private).
