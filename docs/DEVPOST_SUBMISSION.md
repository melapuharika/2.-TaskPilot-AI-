# TaskPilot AI — Devpost Submission Draft (Codegeist 2026)

> **Status:** Draft prepared offline. Replace `[PENDING ...]` placeholders **only** after completing live Forge registration, deployment, sharing link generation, and public YouTube upload.

---

## 1. Project Name
**TaskPilot AI**

## 2. Tagline
Read-only Atlassian Forge sprint health, Team Attention Radar, and local rule-based standup & priority intelligence inside Jira.

## 3. Problem Statement
Engineering teams juggle sprint status, due dates, blockers, and teammate workload across dozens of Jira issues. Overdue tasks, stalled work, explicit blockers, and capacity overload often stay buried until standup or sprint review is already late—while unsafe spreadsheet exports and opaque AI tools introduce security and hallucination risks.

## 4. Solution
**TaskPilot AI** embeds a clean, read-only project intelligence dashboard directly inside Jira via `jira:projectPage` (and includes a standalone local Demo Mode for instant offline exploration). It combines an evidence-based **Team Attention Radar**, deterministic local AI summaries/priority suggestions/sprint insights/standup reports, workload capacity analytics, and OWASP formula-safe CSV export—all powered by least-privilege `read:jira-work` access with zero external AI APIs.

## 5. Key Features
- **Overview Dashboard:** Sprint completion %, story-point progress, active in-progress/review counts, velocity bar chart, status donut breakdown, and upcoming deadlines.
- **Team Attention Radar:** Flags overdue tasks, approaching 3-day deadlines, stale 7-day tasks, explicit `issuelinks`/flagged blockers, and overloaded team members—strictly from verified evidence.
- **Read-Only Jira Tasks (`My Tasks`):** Search, status/priority filtering, List and Kanban Board views, keyboard-accessible task detail modal (`Escape` to close), and strict read-only enforcement when hosted in Jira.
- **Deterministic Local AI Assistant (Zero External APIs):** Rule-based local engines for task summaries (`Summarize TP-108`), explainable priority suggestions, sprint workload insights, and formatted daily standup & progress reports—never inventing missing fields or mutating issues.
- **Reports & Safe CSV Export:** Velocity overview, completion-by-category bars, and browser CSV export neutralizing OWASP formula-injection prefixes (`=`, `+`, `-`, `@`, tab, CR).
- **Theme & Honest Integration Controls (`Settings`):** Light/Dark CSS token themes and strict isolation between Jira Mode, Error State (no silent Demo fallback), and standalone Demo Mode.

## 6. Technology Stack
- **Platform:** Atlassian Forge (`@forge/api@8.6.1`, `@forge/resolver@2.0.2`, `@forge/bridge@7.5.1`, `nodejs26.x`, `manual@2026` esbuild bundling)
- **Frontend:** React 18, TypeScript 5.7 (strict mode), Vite 6 (`base: './'`), Vanilla CSS design tokens, `lucide-react`
- **Testing:** Node.js built-in test runner (`node --test tests/*.test.ts`, 30 test files / 160 passing tests)

## 7. Architecture
- **Frontend (`dist/`):** Vite builds the Custom UI bundle and lazy-loads `@forge/bridge` via `src/services/forgeBridgeBootstrap.ts` only when embedded in a Jira iframe (`window.self !== window.top`). Standalone browser tabs run Demo Mode with zero `@forge/bridge` download.
- **Backend (`backend/dist/index.js`):** `src/index.ts` wires `@forge/api` (`api.asUser().requestJira` + `route`) and `@forge/resolver` into a fail-closed entry builder (`backend/src/forgeEntry.ts`) that validates `req.context.extension.project.key` (`INVALID_CONTEXT`), enforces a strict read-only route allowlist (`GET /rest/api/3/field` and `POST /rest/api/3/search/jql`), discovers custom Story Points/Flagged fields, maps issues safely, and sanitizes all upstream errors.

## 8. GitHub Repository
- **URL:** `https://github.com/melapuharika/2.-TaskPilot-AI-` *(Note: currently Private — confirm visibility preference before final Devpost submission)*

## 9. Demo Video (YouTube, Public, < 5 min)
- `[PENDING — Record using docs/DEMO_VIDEO_SCRIPT.md after live Forge verification and upload as Public on YouTube]`

## 10. Forge Installation Link
- `[PENDING — Complete forge register, forge lint, forge deploy -e production, enable Distribution sharing in Atlassian Developer Console, and paste verified install link here]`

## 11. Setup Instructions (For Judges)
### Option A: Install via Forge Share Link (After Phase 8)
1. Open the Forge installation link above while signed in to your Jira Cloud test site.
2. Select a Jira Software project containing sample issues and authorize the single read-only scope (`read:jira-work`).
3. Open **TaskPilot AI** from the Jira project left sidebar (`jira:projectPage`).
4. Explore **Overview**, **My Tasks** (read-only), **Team Insights**, **AI Assistant**, **Reports** (CSV export), and **Settings** (Light/Dark theme).

### Option B: Run Standalone Demo Mode Locally
```bash
git clone https://github.com/melapuharika/2.-TaskPilot-AI-.git
cd 2.-TaskPilot-AI-
npm install
npm run dev
```
Open `http://localhost:5173/` to explore all 6 pages immediately in **Demo Mode – Not Connected to Jira**.

## 12. Known Limitations
- **AI is deterministic & local:** All summaries, priority suggestions, sprint insights, and standup reports use deterministic local TypeScript rules—no generative LLM/external API is called.
- **Strictly read-only:** TaskPilot AI never creates, updates, transitions, or deletes Jira issues.
- **Jira fields omitted when unavailable:** Capacity hours, focus scores, and historical sprint velocity remain `null` / `[]` in Jira Mode rather than being fabricated.
- **Pagination UI:** Backend and `jiraDataSource` preserve `PaginationState` (`truncated`, `nextPageToken`) and `getNextPageOptions()`, while the UI currently renders page 1.

## 13. Track Selection & Submission Window (Codegeist 2026)
- **Recommended Track:** **Apps for Software Teams**
- **Verified Codegeist 2026 Window:**
  - **Submission Deadline:** **December 22, 2026, 12:00 PM PST** (~1:30 AM IST on December 23, 2026)
  - **Judging Period:** January 5, 2027 – February 3, 2027
  - **Winners Announced:** February 15, 2027
