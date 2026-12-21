# Future Atlassian Jira & Forge Setup Checklist

> **Current Status:** **NOT CONNECTED & NOT DEPLOYED.**
> TaskPilot AI currently runs entirely locally in **Demo Mode**. No Atlassian account, Jira Cloud site, Forge CLI, Forge app ID, API token, or billing plan has been configured or accepted.

This document is a **planning checklist only** for whenever you decide to connect TaskPilot AI to a real Atlassian Jira Cloud test site in a future phase.

---

## What You Will Need First (Account-Dependent)

Before any live integration can begin, you will need:

1. **An Atlassian account** (created directly by you — never share passwords, recovery codes, or tokens).
2. **A Jira Cloud test or sandbox site** with at least one sample project (recommended: do not test on a production company site first).
3. **Node.js** matching current Atlassian Forge CLI requirements (verify supported Node LTS versions on Atlassian's official documentation at setup time).
4. **Explicit review of Atlassian Developer & Forge Terms** before registering an app or installing anything onto a site.

---

## Planned Forge Packages & Runtime Glue (Not Installed Yet)

None of the packages below are currently installed in `package.json`:

- `@forge/cli` — global/dev CLI for registering, deploying, and installing Forge apps (`forge login`, `forge create`, `forge deploy`, `forge install`).
- `@forge/api` — provides `api.asUser().requestJira(...)` and the `route` tagged template literal for backend calls.
- `@forge/resolver` — registers `backend/src/resolverHandlers.ts` handlers (key: `getDashboardData`).
- `@forge/bridge` — provides frontend `invoke` passed into `createJiraResolverClient(invoke)` / `createJiraDataSource`.

**Files that will be added or updated only when approved:**

- Root `manifest.yml` — declaring the Jira UI module (e.g., `jira:globalPage` or `jira:projectPage`), `resources` pointing at `dist/`, resolver `function`, and least-privilege scopes.
- `backend/src/index.ts` — thin `@forge/resolver` entry wiring `createAllowlistedRequestJira` with:
  ```ts
  {
    fields: route`/rest/api/3/field`,
    searchJql: route`/rest/api/3/search/jql`,
  }
  ```
- Frontend bridge wiring passing `@forge/bridge`'s `invoke` into `createJiraDataSource` and activating the switch inside `src/services/serviceFactory.ts`.
- Adding a `readOnly` prop to `MyTasksPage` so `New Task` and status editing stay hidden/disabled when viewing live read-only Jira issues.
- Verifying Forge bundler compatibility with `backend/src/*` importing shared modules from `../../src/...` with `.ts` extensions.

---

## Planned Read-Only Endpoints & Scopes (Least Privilege)

TaskPilot AI's offline Jira architecture is strictly **read-only**:

| Planned Endpoint | Purpose |
| --- | --- |
| `GET /rest/api/3/field` | Discover site-specific custom field IDs (`Story Points`, `Flagged`) |
| `POST /rest/api/3/search/jql` | Fetch read-only project issues using token-based pagination (`nextPageToken`, `isLast`) |

- **Scope to review:** `read:jira-work` (confirm exact required scopes for both endpoints against current official Atlassian REST API v3 documentation before deployment).
- **Use `api.asUser()`** so every Jira request respects the logged-in user's own permissions.
- **No write scopes** (`write:jira-work`), **no external egress**, and **no Forge LLM scopes** are planned or required.

*(Note: Optional future features such as a project-picker endpoint or Jira Software Agile sprint velocity APIs would require separate design review, endpoint approval, and scope verification.)*

---

## Pricing, Quotas & Billing Review

Before creating or deploying a Forge app:

- Review **current Atlassian Forge pricing and free-tier quotas** directly on Atlassian's official pricing documentation (Forge uses consumption-based billing for platform resources such as Functions GB-seconds, storage, and logs; Forge Containers and Forge LLMs have separate billing rules).
- Keep your initial test strictly on a personal/developer sandbox site and monitor usage in the Atlassian Developer Console.
- Do **not** accept any paid-service or billing terms until you have reviewed them yourself and confirmed they match your budget and goals.

---

## Important Security Reminders

- Never commit `.env` files, API tokens, OAuth secrets, private keys, or personal Forge configs to Git or GitHub.
- Do not log raw Jira issue contents, user emails, or error payloads in `forge logs`.
- Do not bypass Atlassian authentication, authorization, billing, or consent prompts.
- Keep **Demo Mode** clearly labeled and separate from **Jira Mode** so sample data is never mistaken for live Jira data.
