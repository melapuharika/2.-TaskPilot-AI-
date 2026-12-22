# Privacy Policy — TaskPilot AI

**Last Updated:** December 22, 2026  
**Project Status:** Local Demo Mode Prototype (Live Atlassian Jira / Forge integration is **not yet deployed**).  
**Contact:** `[INSERT SUPPORT EMAIL OR PUBLIC GITHUB REPOSITORY ISSUES URL BEFORE PUBLISHING]`

---

## 1. Scope & Current Deployment Status

TaskPilot AI is currently an **un-deployed** local software project running in **Demo Mode** (`src/data/mockData.ts`). While Atlassian Forge scaffolding (`manifest.yml`, `src/index.ts`, `src/services/forgeBridgeBootstrap.ts`) exists in the repository for future read-only Jira Cloud (`jira:projectPage`) integration, the Forge app is **not currently deployed or active on any Jira Cloud site**.

This Privacy Policy describes the actual behavior verified in the current TaskPilot AI source code (`src/` and `backend/src/`).

---

## 2. Data We Collect, Access, Store, and Share Today (Demo Mode)

Based on source-code inspection of TaskPilot AI:

1. **No Personal Data Collection by TaskPilot AI:** In Demo Mode, TaskPilot AI operates solely on hardcoded, fictional sample data (`src/data/mockData.ts`). Any task edits, theme toggles, or workspace profile inputs entered in the **Settings** or **My Tasks** pages remain strictly in temporary browser memory (React state) and are discarded on page reload or Refresh.
2. **No Persistent Browser Storage or Tracking Cookies:** TaskPilot AI source code does **not** use `localStorage`, `sessionStorage`, `document.cookie`, advertising trackers, or third-party analytics SDKs.
3. **No External AI APIs or Network Egress:** All AI Assistant summaries, priority suggestions, sprint insights, and standup reports run locally using deterministic TypeScript rules. TaskPilot AI source code makes **no** `fetch()` or `axios` requests to external servers or paid AI APIs.
4. **Local File Downloads Only:** When you click **Export CSV** on the **Reports** page, CSV generation happens locally in your browser without uploading data to any server.
5. **No Data Sharing or Sale:** TaskPilot AI does not sell, rent, or transmit user data to third parties.

*(Note: When running the project locally or hosting static pages—for example via Vite dev server or GitHub Pages—standard web server/hosting infrastructure logs such as IP address or HTTP request metadata may be processed by your browser or the hosting provider.)*

---

## 3. Future Read-Only Jira Cloud / Forge Behavior (Not Yet Deployed)

When TaskPilot AI is deployed to Atlassian Forge in the future (using the single least-privilege scope `read:jira-work` declared in `manifest.yml`):

- **Read-Only Access:** TaskPilot AI is designed to read Jira field metadata (`GET /rest/api/3/field`) and project issues (`POST /rest/api/3/search/jql`) as the signed-in Atlassian user (`api.asUser().requestJira(...)`), scoped strictly to the active Jira project page.
- **No Jira Writes or Forge Storage:** TaskPilot AI declares **zero** write scopes (`write:jira-work` is not requested) and **zero** Forge storage (`storage:` is not requested). Issue data is processed transiently to render the dashboard and is not persisted by TaskPilot AI.
- **Atlassian Platform Terms:** Live Forge execution will also be subject to Atlassian's Cloud Terms of Service and Privacy Policy.

---

## 4. Security & Data Minimization

- Upstream Jira HTTP error bodies and raw exception stack traces are discarded and sanitized before reaching the UI.
- CSV exports neutralize spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`, tab, carriage return).
- Please **do not** enter real credentials, API tokens, or sensitive personal information into Demo Mode forms.

---

## 5. Changes & Contact

Because TaskPilot AI is under active development, this Privacy Policy will be updated before live Forge deployment or public distribution if data handling changes.

For questions or requests, contact: `[INSERT SUPPORT EMAIL OR PUBLIC GITHUB REPOSITORY ISSUES URL BEFORE PUBLISHING]`
