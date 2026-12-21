# TaskPilot AI

**TaskPilot AI** is an AI-assisted sprint, task, and team intelligence dashboard built with **React + TypeScript + Vite** and **Vanilla CSS design tokens**.

> **Current Status:** Running **100% locally in Demo Mode** using isolated sample data (`src/data/mockData.ts`). **Jira Mode is currently disconnected and read-only.** Offline Atlassian Forge / Jira adapter preparation is complete and tested with mocked transports only — **this is not a live Jira integration**, and **no external or paid AI APIs are connected.**

---

## Key Features Across All 6 Pages

1. **Overview** — Sprint completion KPIs, story-point progress, risk/blocked counts, dynamic sprint velocity bar chart, task status donut chart, live advisory **Team Attention Radar**, AI sprint highlights, recent activity, and upcoming deadlines table.
2. **My Tasks** — Search (key, title, category), status and priority filters with empty-state `Clear Filters`, **List** and **Kanban Board** views, task detail modal (keyboard `Enter` / `Space` / `Escape` support), local status updates, and collision-safe Demo task creation with strict `storyPoints` validation and `Unassigned` handling.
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

## Tech Stack

- **Frontend:** React 18, TypeScript 5.7 (strict mode), Vite 6 (`base: './'` for future Forge Custom UI compatibility)
- **Styling:** Vanilla CSS with reusable design tokens (`tokens.css`, `global.css`, `layout.css`) and light/dark theme support
- **Icons & Charts:** `lucide-react` icons + lightweight zero-dependency SVG/CSS charts
- **Testing:** Node.js built-in test runner (`node --test tests/*.test.ts`)
- **Offline Backend Prep:** Strict, DOM-free TypeScript (`backend/tsconfig.json`) with zero `@forge/*` imports and zero network calls

---

## Current Project Status

| Area | Status |
| --- | --- |
| Demo Mode dashboard (6 pages, local CRUD, charts, CSV export) | **Working locally** |
| Local deterministic AI engines (Summaries, Priorities, Insights, Standup Report) | **Working locally (zero paid APIs)** |
| Team Attention Radar (overdue, approaching, stale, blocked, overload) | **Working locally (advisory only)** |
| Offline Jira / Forge read-only architecture & 6-layer mocked tests | **Prepared offline (not live)** |
| Live Atlassian account / Jira Cloud site / Forge deployment | **Not started / disconnected** |

---

## Prerequisites

- **Node.js** with built-in test runner and native TypeScript type-stripping support (verified locally with Node.js `v26.15.1`)
- **npm** (verified locally with `11.21.3`)

No Atlassian account, Forge CLI, Docker, database, or API keys are required to run this project.

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Start the local development server (default: http://localhost:5173/)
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

## Testing

The automated test suite uses Node's built-in test runner with **zero extra test dependencies**:

- **22 test files** in `tests/`
- **129 passing tests** (last verified in Phase 6 Offline Preparation – Step 5, `0` failed, `0` skipped)
- Covers:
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
├── backend/                     # Offline, framework-independent read-only backend prep
│   ├── tsconfig.json            # Strict ES2022 config (no DOM, no @forge/* packages)
│   └── src/
│       ├── dashboardService.ts  # Field discovery, pagination, error mapping, Radar
│       ├── forgeJiraClient.ts   # Injectable requestJira wrapper (read-only endpoints)
│       ├── forgeRouteAllowlist.ts # Exact-match allowlist -> pre-built Forge Route table
│       ├── jiraClient.ts        # Read-only JiraClient interface & safe error class
│       ├── resolverHandlers.ts  # Sanitized ResolverResult<T> envelopes
│       └── validation.ts        # Delegates projectKey to shared src/utils/projectKey.ts
├── docs/
│   ├── ARCHITECTURE.md          # Beginner-friendly architecture guide & diagram
│   └── JIRA_FORGE_SETUP.md      # Prerequisites checklist for future Jira/Forge setup
├── src/
│   ├── App.tsx                  # Shell, navigation, async loading, Refresh, Demo edits
│   ├── main.tsx                 # Entry point wrapped in React ErrorBoundary
│   ├── components/              # AsyncState, AttentionRadarPanel, Charts, ErrorBoundary, Sidebar, StatusBadge, TopBar
│   ├── data/                    # Isolated fake Demo Mode dataset (mockData.ts)
│   ├── pages/                   # Overview, MyTasks, TeamInsights, AIAssistant, Reports, Settings
│   ├── services/                # DataSource contract, factory, demoService, offline Jira modules, AI engines
│   ├── styles/                  # tokens.css, global.css, layout.css
│   ├── types/                   # Shared TypeScript interfaces
│   └── utils/                   # csv.ts, taskKey.ts, workload.ts, projectKey.ts
├── tests/                       # 22 Node built-in test files (129 passing tests)
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.ts               # Configured with base: './' for Custom UI compatibility
```

---

## Security & Read-Only Design

- **Zero secrets / zero external egress:** No API keys, tokens, credentials, `fetch()`, `axios`, external AI SDKs, `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `innerHTML`, or `eval()` exist in `src/` or `backend/src/`.
- **Strict Jira read-only design:** Only `GET /rest/api/3/field` and `POST /rest/api/3/search/jql` are allowed in `forgeRouteAllowlist.ts`. Write methods (`PUT`, `PATCH`, `DELETE`, issue creation/transitions/comments) are rejected before reaching transport, and `createJiraDataSource` returns a frozen object with zero write methods.
- **Input & output safety:** Shared `PROJECT_KEY_PATTERN` validates project keys before calling `invoke`, error bodies from upstream responses are discarded, exceptions are sanitized, CSV exports neutralize formula injection, and `ErrorBoundary` hides raw stack traces.
- **Honest data handling:** Unavailable Jira fields (`capacityHours`, `assignedHours`, `focusScore`, `velocity`, `activity`, `aiInsights`, `reports`) remain `null` or `[]` — never fabricated from Demo Mode.

---

## Known Limitations & Future Improvements

- **Not production-ready or live-connected to Jira:** Jira integration is offline and tested against mocked transports only.
- **Demo Mode edits are in-memory only:** Creating tasks or changing statuses resets when clicking the TopBar Refresh button (no confirmation banner yet) or reloading the browser.
- **Missing `updatedAt` in Demo dataset:** `DEMO_TASKS` has `0/10` tasks with `updatedAt`, so stale-task detection is honestly flagged as partial/skipped in the generated reports.
- **Pagination UI not wired yet:** `jiraService.ts` preserves `truncated` and `nextPageToken`, while `jiraDataSource.ts` currently adapts down to `TaskItem[]` / `TeamMember[]` only.
- **Read-only task UI flag pending:** `MyTasksPage` will need an explicit `readOnly` prop before displaying live read-only Jira issues (currently `JiraNotConnectedState` replaces it in Jira Mode).
- **No automated DOM/React component test runner:** UI behavior is checked via strict TypeScript plus manual/live browser QA.
- **Minor accessibility/responsive polish items:** Modals support `Escape`, initial focus, and trigger restoration without a full Tab focus trap; some per-row `<select>` controls use `aria-label` without `id`/`name`; minor heading/key wrapping occurs at `390px`.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the modules connect and [docs/JIRA_FORGE_SETUP.md](docs/JIRA_FORGE_SETUP.md) for future Atlassian/Forge prerequisites.
