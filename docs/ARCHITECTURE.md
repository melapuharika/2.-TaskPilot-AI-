# TaskPilot AI — Architecture Guide

This document explains how **TaskPilot AI** is organized in plain, beginner-friendly language.

> **Important:** Right now, only **Demo Mode** runs inside the browser using local fake data (`src/data/mockData.ts`). The **Jira / Forge backend stack** described below is **offline preparation only** — it has been tested strictly with mocked transports and **is not connected to any live Jira site or Atlassian Forge app**.

---

## High-Level Architecture

```mermaid
flowchart TD
    UI["React + TypeScript + Vite UI (6 Pages)"]
    SF["serviceFactory.ts (Active Source Switch)"]
    DS["TaskPilotDataSource (Async Promise Contract)"]
    DEMO["demoService.ts (ACTIVE — Local Sample Data)"]
    JDS["jiraDataSource.ts (OFFLINE — Read-Only Adapter)"]
    JRC["jiraService.ts (createJiraResolverClient)"]
    BRIDGE["Future @forge/bridge invoke('getDashboardData')"]
    RH["backend/src/resolverHandlers.ts"]
    SVC["backend/src/dashboardService.ts"]
    FJC["backend/src/forgeJiraClient.ts"]
    ALLOW["backend/src/forgeRouteAllowlist.ts"]
    MOCK["Mocked Transport (Tests Only Today)"]

    AI["Local Rule-Based Engines (Summaries, Priorities, Insights, Standup Report)"]
    RADAR["attentionRadar.ts (Advisory Risk Signals)"]
    MAP["jiraMapper.ts (Pure Jira -> TaskItem Mapper)"]

    UI --> SF
    SF --> DS
    DS --> DEMO
    DS -. "Not activated yet" .-> JDS
    DEMO --> AI
    DEMO --> RADAR
    JDS --> AI
    JDS --> RADAR
    JDS --> JRC
    JRC -. "Mocked in tests" .-> BRIDGE
    BRIDGE -. "Future Forge runtime" .-> RH
    RH --> SVC
    SVC --> MAP
    SVC --> RADAR
    SVC --> FJC
    FJC --> ALLOW
    ALLOW --> MOCK
```

---

## 1. Frontend (`src/`)

- **React 18 + TypeScript (strict) + Vite 6:** Single-page SaaS dashboard with 6 navigation sections (`Overview`, `My Tasks`, `Team Insights`, `AI Assistant`, `Reports`, `Settings`).
- **Vanilla CSS Design Tokens (`src/styles/`):**
  - `tokens.css` defines colors, spacing, radii, and light/dark theme overrides (`[data-theme="dark"]`).
  - `global.css` styles reusable buttons, badges, cards, tables, modals, and inputs.
  - `layout.css` handles the sidebar, sticky top bar, responsive grids, and mobile drawer breakpoints (`1180px`, `960px`, `820px`, `600px`).
- **Error Protection (`src/components/ErrorBoundary.tsx`):** Wraps `<App />` in `src/main.tsx` and shows a safe generic fallback UI with a working `Reload Page` button without exposing raw error details.
- **UI Isolation:** Pages and components never import `mockData.ts` or `demoService.ts` directly. All data loads asynchronously through `serviceFactory.ts` with loading, error/retry, empty, and refresh states.
- **Build Target:** `vite.config.ts` sets `base: './'` so generated assets in `dist/` use relative paths (`./assets/...`) for future Atlassian Forge Custom UI hosting.

---

## 2. `TaskPilotDataSource` Abstraction

Defined in `src/services/dataSource.ts`, `TaskPilotDataSource` is the single async contract (`Promise`-returning methods) between the UI and any data source:

- `getIntegrationStatus()`
- `getInitialSettings()`
- `getTasks()`
- `getTeamMembers()`
- `getVelocity()`
- `getActivity()`
- `getAIInsights()`
- `getReports()`
- `getPromptSuggestions()`
- `getAttentionSignals(currentTasks, team, referenceDate?)`
- `generateAssistantReply(prompt, currentTasks, team)`

Because every method returns a `Promise`, switching from local Demo Mode to a real async Jira resolver later will not require rewriting dashboard pages.

`src/services/serviceFactory.ts` is the central switch point. Right now `getActiveDataSourceMode()` always returns `'demo'` and `getDataSource()` always returns `demoService` because `isJiraConnected()` returns `false`.

---

## 3. Demo Service (`src/services/demoService.ts`)

- **Currently the only active data source.**
- Reads sample data from `src/data/mockData.ts` and returns cloned copies so callers cannot mutate the source arrays.
- Zero network requests and zero artificial delays.
- Routes AI Assistant prompts to the local deterministic engines while preserving existing Demo Mode snapshot, overload, risk, standup draft, and architecture-note replies.

---

## 4. Local AI Engines & Attention Radar

All "AI" features are **100% local, deterministic, rule-based TypeScript modules** — no external LLMs, API keys, or paid services are used, and no engine ever mutates task data or invents missing information:

- **`src/services/taskSummaryEngine.ts`** — Grounded single-task summaries from title, description, status, priority, assignee, due date, story points, and explicit blocker fields.
- **`src/services/prioritySuggestionEngine.ts`** — Explainable, advisory-only priority scoring using explicit UTC reference dates. Completed tasks always stay `keep` (`0` score); priorities are never auto-downgraded or mutated.
- **`src/services/sprintInsightsEngine.ts`** — Separates task completion from story-point completion (and keeps `DEMO_VELOCITY` completely separate), validates capacity hours strictly (`finite > 0` capacity, `finite >= 0` assigned), uses sum-ratio aggregate utilization, applies thresholds on unrounded ratios, normalizes blank categories to `'Uncategorized'`, and outputs evidence-based recommendations.
- **`src/services/standupReportEngine.ts`** — Reuses the three engines above to generate daily standup & progress reports with verified `IntegrationStatus` source labels, existing `TaskItem.aiNote` reuse, and consistent `(+X more)` truncation across all 8 sections.
- **`src/services/attentionRadar.ts`** — Advisory signal detector for `overdue`, `approaching-deadline` (3 days), `stale` (7 days, only with valid `updatedAt`), `blocked` (explicit metadata only — never guessed from prose), and `team-overload` (valid positive capacity only).

---

## 5. Offline Jira Adapter & Backend Stack

Every module below is **strictly read-only**, contains **zero `@forge/*` imports**, makes **zero real network calls**, and uses dependency injection so tests can supply mock functions:

1. **`src/utils/projectKey.ts`** — Single shared validation contract (`PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,19}$/`) reused by both frontend and backend. Rejects empty, internal-whitespace, lowercase, unsafe, overly long (`> 20`), and non-string keys before any resolver invocation.
2. **`src/services/jiraDataSource.ts`** — Frozen 11-method `TaskPilotDataSource` adapter backed by `createJiraResolverClient(invoke)`. Coalesces concurrent calls, keeps `connected: false`, keeps unavailable metrics honestly `null` (`capacityHours`, `assignedHours`, `focusScore`) or `[]` (`velocity`, `activity`, `aiInsights`, `reports`), and never falls back to Demo Mode data. **Not activated in `serviceFactory.ts`.**
3. **`src/services/jiraService.ts`** — `createJiraResolverClient(invoke)` validates `projectKey` before calling `invoke`, unwraps `ResolverResult<JiraDashboardPayload>`, validates array element shapes (`TaskItem`, `TeamMember`, `AttentionSignal`), and sanitizes unexpected exceptions into `JiraClientError`.
4. **`backend/src/resolverHandlers.ts`** — Validates payload object, `projectKey`, pagination `limit` (`1–100`), and opaque `nextPageToken`; returns sanitized `{ ok: true, data }` or `{ ok: false, error }` envelopes without leaking raw errors or stack traces.
5. **`backend/src/dashboardService.ts`** — Builds safe JQL (`project = "<KEY>" ORDER BY updated DESC`), discovers site-specific `Story Points` and `Flagged` field IDs dynamically, handles Jira's `isLast` + `nextPageToken` pagination, maps HTTP `401`/`403`/`404`/`429` safely, maps issues via `src/services/jiraMapper.ts`, runs `attentionRadar.ts`, and leaves Jira member capacity/focus `null`.
6. **`backend/src/forgeJiraClient.ts`** — Implements the read-only `JiraClient` interface (`GET /rest/api/3/field`, `POST /rest/api/3/search/jql`) using an injected `requestJira` function. Discards raw error response bodies immediately, handles `204`/non-JSON responses safely, and validates finite HTTP status codes.
7. **`backend/src/forgeRouteAllowlist.ts`** — Exact-match `Map` allowlist accepting **only** `GET /rest/api/3/field` and `POST /rest/api/3/search/jql`, forwarding only pre-built route objects from a `ForgeRouteTable` (ready for future `@forge/api` `route` tagged template literals). Rejects unknown paths, path variations, prototype keys, wrong HTTP methods, and write endpoints before transport.

### Tested Offline End-to-End Only

`tests/fullJiraIntegrationChain.test.ts` exercises the complete 6-layer chain (`createJiraDataSource → createJiraResolverClient → createResolverHandlers → createForgeJiraClient → createAllowlistedRequestJira → mocked transport`) with `globalThis.fetch` disabled to throw. All `129` tests run purely offline against mocked data — **no real Jira Cloud server or Forge runtime has been called yet.**
