# TaskPilot AI — Codegeist 2026 Demo Video Script & Recording Checklist

> **Target Length:** 3 minutes 30 seconds (strictly under Devpost's 5-minute maximum)  
> **Honesty Rule:** Show only real, working functionality. Record Jira project-page scenes **after** completing Phase 4–7 (`forge register`, `forge deploy -e development`, `forge install -e development`). Clearly distinguish Demo Mode sample data from live Jira data.

---

## 3:30 Video Script

### 0:00 – 0:30 | Hook & Problem
- **Visual:** Overview dashboard (Light Theme) or live Jira `jira:projectPage` tab.
- **Narration:**
  > "Engineering teams track dozens of Jira issues across sprints, yet overdue tasks, hidden blockers, and teammate overload often go unnoticed until sprint review is already late. Meet **TaskPilot AI** — an Atlassian Forge project-page dashboard that turns raw sprint and issue data into clear, read-only delivery intelligence."

### 0:30 – 1:15 | Live Jira Project Page & Read-Only Architecture
- **Visual:** Open TaskPilot AI inside a Jira project page (`https://melapuharika.atlassian.net` test project). Point to the `Jira (Read-Only)` badge, Overview KPIs, and My Tasks read-only view.
- **Narration:**
  > "TaskPilot AI runs directly inside Jira as a `jira:projectPage` Custom UI app using `@forge/bridge` and a Node 26 Forge resolver. By design, it requests only the least-privilege `read:jira-work` scope and enforces an exact-match backend route allowlist (`GET /rest/api/3/field` and `POST /rest/api/3/search/jql`). Project context is validated fail-closed on every resolver call, and My Tasks stays strictly read-only so no Jira issues are ever modified."

### 1:15 – 2:05 | Team Attention Radar & Live Risk Reactivity
- **Visual:** Show **Team Attention Radar** on Overview, then switch to **Demo Mode** (`http://localhost:5173/`) to demonstrate interactive risk updates (mark `TP-108` as Done in **My Tasks**, return to **Overview**, show Attention Radar and `Risk / Blocked Items` updating immediately; click **Refresh** to reset).
- **Narration:**
  > "The **Team Attention Radar** surfaces overdue issues, approaching 3-day deadlines, stale 7-day tasks, explicit blockers, and teammate overload — always grounded in explicit evidence rather than guesswork. Here in standalone Demo Mode, completing `TP-108` clears its overdue and blocked signals immediately."

### 2:05 – 2:55 | Deterministic Local AI Assistant & Team Insights
- **Visual:** Open **Team Insights** (capacity bars, focus metrics, rebalance helpers), then **AI Assistant** and click:
  1. `Summarize TP-108`
  2. `Suggest task priorities`
  3. `Sprint insights and workload recommendations`
  4. `Generate daily standup and progress report`
- **Narration:**
  > "TaskPilot AI's assistant is 100% deterministic and rule-based — running locally with zero external LLM APIs, zero API keys, and zero data egress. Teams get grounded task summaries, explainable priority raise suggestions, sprint workload recommendations based strictly on valid capacity hours, and a formatted daily standup report in one click."

### 2:55 – 3:30 | Formula-Safe CSV Export, Dark Theme & Wrap-Up
- **Visual:** Open **Reports** (Velocity chart, Completion by Category, click **Export CSV**), toggle **Dark Theme**, and show **Settings**.
- **Narration:**
  > "Finally, **Reports** exports sprint data with OWASP spreadsheet formula-injection protection, and **Settings** provides instant Light/Dark themes plus transparent connection status with zero silent fallback to sample data. Built with React, TypeScript, Vite, and Atlassian Forge — thank you for watching!"

---

## Recording Checklist

### Before Recording
- [ ] Complete **Phase 4–7**: `forge register`, `forge lint`, `forge deploy -e development`, `forge install -e development`, and live Jira verification.
- [ ] Confirm test Jira project contains clean, non-sensitive sample issues (no personal emails, tokens, or real customer data).
- [ ] Set display resolution to `1920x1080` or `1280x800` at 100% browser zoom; hide bookmarks bar and personal notifications.
- [ ] Keep **Existing Demo Mode Screenshots** (`docs/screenshots/`) as backup visual assets if needed.

### During & After Recording
- [ ] Total runtime is **between 3:00 and 4:30** (strictly under Devpost's 5:00 cap).
- [ ] Audio is clear with **no copyrighted background music or third-party trademarks**.
- [ ] Both **live Jira `jira:projectPage`** and **AI Assistant / Attention Radar / CSV Export** are clearly shown.
- [ ] Upload to **YouTube** as **Public** (not Private).
- [ ] Paste the verified YouTube URL into `docs/DEVPOST_SUBMISSION.md` and the Devpost form.
