# TaskPilot AI

**An AI-assisted sprint, task, and team intelligence dashboard built with React, TypeScript, Vite, and Vanilla CSS design tokens — architected for safe, read-only Atlassian Jira / Forge integration.**

[Screenshots](#screenshots-demo-mode-sample-data) · [60-Second Demo Walkthrough](#60-second-guided-demo-walkthrough) · [Architecture](docs/ARCHITECTURE.md) · [Jira & Forge Setup Checklist](docs/JIRA_FORGE_SETUP.md) · [Testing](#testing--quality-highlights)

> **Current Status:** Running **100% locally in Demo Mode** using isolated sample data (`src/data/mockData.ts`). **Jira Mode is currently disconnected and read-only.** Offline Atlassian Forge / Jira adapter preparation is tested with mocked transports only — **this is not a live Jira integration**, and **no external or paid AI APIs are connected.**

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

- **Zero secrets / zero external egress:** No API keys, tokens, credentials, `fetch()`, `axios`, external AI SDKs, `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `innerHTML`, or `eval()` exist in `src/` or `backend/src/`.
- **Strict Jira read-only design:** Only `GET /rest/api/3/field` and `POST /rest/api/3/search/jql` are allowed in `backend/src/forgeRouteAllowlist.ts`. Write methods (`PUT`, `PATCH`, `DELETE`, issue creation/transitions/comments) are rejected before reaching transport, and `createJiraDataSource` returns a frozen object with zero write methods.
- **Input & output safety:** Shared `PROJECT_KEY_PATTERN` validates project keys before calling `invoke`, upstream error bodies are discarded, exceptions are sanitized, CSV exports neutralize formula injection, and `ErrorBoundary` hides raw stack traces.
- **Honest data handling:** Unavailable Jira fields (`capacityHours`, `assignedHours`, `focusScore`, `velocity`, `activity`, `aiInsights`, `reports`) remain `null` or `[]` — never fabricated from Demo Mode.

---

## Architecture Snapshot

UI pages load data asynchronously through `serviceFactory.ts → TaskPilotDataSource`, keeping the React frontend completely decoupled from data sources. Today `demoService.ts` is active; the offline 6-layer read-only Jira stack (`jiraDataSource → jiraService → resolverHandlers → dashboardService → forgeJiraClient → forgeRouteAllowlist`) is tested locally against mocked transports only.

Read the full walkthrough and Mermaid diagram in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

---

## Tech Stack

- **Frontend:** React 18, TypeScript 5.7 (strict mode), Vite 6 (`base: './'` for future Forge Custom UI compatibility)
- **Styling:** Vanilla CSS with reusable design tokens (`tokens.css`, `global.css`, `layout.css`) and light/dark theme support
- **Icons & Charts:** `lucide-react` icons + lightweight zero-dependency SVG/CSS charts
- **Testing:** Node.js built-in test runner (`node --test tests/*.test.ts`)
- **Offline Backend Prep:** Strict, DOM-free TypeScript (`backend/tsconfig.json`) with zero `@forge/*` imports and zero network calls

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
| `npm run typecheck` | Runs the frontend TypeScript strict check (`tsc --noEmit`) |
| `npx tsc -p backend/tsconfig.json --noEmit` | Runs the offline backend TypeScript strict check |
| `npm test` | Runs all `22` unit and integration test files via `node --test tests/*.test.ts` |
| `npm run preview` | Serves the built `dist/` bundle locally for preview |

---

## Testing & Quality Highlights

The automated test suite uses Node's built-in test runner with **zero extra test dependencies**:

- **22 test files** in `tests/`
- **129 passing tests** (last verified in Phase 6 Offline Preparation – Step 5, `0` failed, `0` skipped)
- **Strict TypeScript:** frontend (`tsconfig.json`) and backend (`backend/tsconfig.json`) both pass with `0` errors
- **Live Browser QA (Phase 5 Step 5.3):** verified all 6 pages, task creation/validation, keyboard `Space`/`Enter`/`Escape`, live Attention Radar updates, all 9 AI prompts, CSV export trigger, Jira Mode read-only empty state, Light/Dark themes, and responsive layouts (`1440px`, `960px`, `600px`, `390px`) with `0` console errors and `0` failed network requests.
- **Test coverage areas:**
  - Team Attention Radar rules and UI/demo integration
  - Local AI engines (task summary, priority suggestion, sprint insights, standup report)
  - CSV formula-injection escaping, quoting, filename sanitization, and collision-safe task keys
  - Demo data consistency, `serviceFactory`, and getter immutability
  - Shared workload validation helpers (`NaN`, `Infinity`, negative/null hours)
  - Offline Jira mapper, project-key validation contract, backend dashboard service, Forge adapter, resolver envelopes, route allowlist, Jira `DataSource` adapter, and a **full 6-layer end-to-end mocked integration chain**

---

## Project Structure

```text
taskpilot-ai/
├── backend/                       # Offline, framework-independent read-only backend prep
│   ├── tsconfig.json              # Strict ES2022 config (no DOM, no @forge/* packages)
│   └── src/
│       ├── dashboardService.ts    # Field discovery, pagination, error mapping, Radar
│       ├── forgeJiraClient.ts     # Injectable requestJira wrapper (read-only endpoints)
│       ├── forgeRouteAllowlist.ts # Exact-match allowlist -> pre-built Forge Route table
│       ├── jiraClient.ts          # Read-only JiraClient interface & safe error class
│       ├── resolverHandlers.ts    # Sanitized ResolverResult<T> envelopes
│       └── validation.ts          # Delegates projectKey to shared src/utils/projectKey.ts
├── docs/
│   ├── screenshots/               # 5 clean Demo Mode screenshots (sample data)
│   ├── ARCHITECTURE.md            # Beginner-friendly architecture guide & diagram
│   └── JIRA_FORGE_SETUP.md        # Prerequisites checklist for future Jira/Forge setup
├── src/
│   ├── App.tsx                    # Shell, navigation, async loading, Refresh, Demo edits
│   ├── main.tsx                   # Entry point wrapped in React ErrorBoundary
│   ├── components/                # AsyncState, AttentionRadarPanel, Charts, ErrorBoundary, Sidebar, StatusBadge, TopBar
│   ├── data/                      # Isolated fake Demo Mode dataset (mockData.ts)
│   ├── pages/                     # Overview, MyTasks, TeamInsights, AIAssistant, Reports, Settings
│   ├── services/                  # DataSource contract, factory, demoService, offline Jira modules, AI engines
│   ├── styles/                    # tokens.css, global.css, layout.css
│   ├── types/                     # Shared TypeScript interfaces
│   └── utils/                     # csv.ts, taskKey.ts, workload.ts, projectKey.ts
├── tests/                         # 22 Node built-in test files (129 passing tests)
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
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
- [x] Offline 6-layer read-only Jira/Forge architecture & mocked end-to-end tests (`129` tests)
- [x] Local documentation, `.gitignore`, and private GitHub repository backup

### Planned Future Work (Requires Jira Cloud Sandbox & Approval)
- [ ] Set up an Atlassian Developer account & Jira Cloud sandbox site (after reviewing Forge pricing and terms)
- [ ] Install Forge packages, add `manifest.yml` and thin `backend/src/index.ts` wrapper (`api.asUser().requestJira`)
- [ ] Verify live `GET /rest/api/3/field`, `POST /rest/api/3/search/jql`, pagination, and custom-field discovery
- [ ] Wire pagination/truncation indicators and a `readOnly` prop on `MyTasksPage` for live Jira issues
- [ ] Optional polish: full modal Tab focus trap, `id`/`name` on table status `<select>` controls, Demo Refresh confirmation banner, and updating legacy `"Phase 2"` UI labels

---

## Known Limitations

- **Not production-ready or live-connected to Jira:** Jira integration is offline and tested against mocked transports only.
- **Demo Mode edits are in-memory only:** Creating tasks or changing statuses resets when clicking the TopBar Refresh button (no confirmation banner yet) or reloading the browser.
- **Missing `updatedAt` in Demo dataset:** `DEMO_TASKS` has `0/10` tasks with `updatedAt`, so stale-task detection is honestly flagged as partial/skipped in the generated reports.
- **Pagination UI not wired yet:** `jiraService.ts` preserves `truncated` and `nextPageToken`, while `jiraDataSource.ts` currently adapts down to `TaskItem[]` / `TeamMember[]` only.
- **Read-only task UI flag pending:** `MyTasksPage` will need an explicit `readOnly` prop before displaying live read-only Jira issues (currently `JiraNotConnectedState` replaces it in Jira Mode).
- **No automated DOM/React component test runner:** UI behavior is checked via strict TypeScript plus manual/live browser QA.
- **Minor accessibility/responsive polish items:** Modals support `Escape`, initial focus, and trigger restoration without a full Tab focus trap; some per-row `<select>` controls use `aria-label` without `id`/`name`; minor heading/key wrapping occurs at `390px`.

---

## Documentation & License

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Beginner-friendly architecture guide and Mermaid diagram
- **[docs/JIRA_FORGE_SETUP.md](docs/JIRA_FORGE_SETUP.md)** — Future Atlassian Jira & Forge prerequisites checklist
- **License:** No open-source license has been selected yet (all rights reserved; repository is currently private).
