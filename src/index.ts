/**
 * src/index.ts — Root Atlassian Forge Resolver Handler
 * ----------------------------------------------------------------------------
 * Referenced by `manifest.yml`:
 *   function:
 *     - key: resolver
 *       handler: index.handler
 *
 * Security & architecture guarantees:
 * - Wires the real `@forge/resolver` `Resolver` and `@forge/api`
 *   `api.asUser().requestJira` + `route` tagged template literals into the
 *   existing fail-closed, read-only `createForgeEntry` factory.
 * - Registers ONLY read-only `getDashboardData` (zero write handlers).
 * - Preserves `INVALID_CONTEXT` fail-closed project-page scoping and the
 *   exact-match `forgeRouteAllowlist` (`GET /rest/api/3/field` and
 *   `POST /rest/api/3/search/jql`).
 * - Excluded from frontend DOM compilation via `tsconfig.json` and never
 *   imported by `index.html` -> `src/main.tsx`, so Vite never bundles any
 *   server-only Forge SDK code into `dist/`.
 */

import api, { route, type Route } from '@forge/api';
import ResolverImport from '@forge/resolver';
import {
  createForgeEntry,
  GET_DASHBOARD_DATA_KEY,
  type CreateForgeEntryOptions,
  type ForgeRequestJiraSendFn,
  type ForgeResolverFn,
  type ForgeResolverInstanceLike,
  type ForgeResolverRequestLike,
} from '../backend/src/forgeEntry.ts';

// Handle both bundler-unwrapped ESM default imports (Forge CLI) and native
// Node.js ESM wrapping of TypeScript CJS `__esModule` exports (`node --test`).
const Resolver =
  typeof ResolverImport === 'function'
    ? ResolverImport
    : (ResolverImport as unknown as { default: typeof ResolverImport }).default;

const forgeApi =
  typeof api?.asUser === 'function'
    ? api
    : (api as unknown as { default: typeof api }).default;

const resolver = new Resolver();

const jiraRoutes = {
  fields: route`/rest/api/3/field`,
  searchJql: route`/rest/api/3/search/jql`,
} as const;

createForgeEntry<Route>({
  routes: jiraRoutes,
  requestJira: (routeObj, init) => forgeApi.asUser().requestJira(routeObj, init),
  createResolver: () => resolver,
});

export const handler = resolver.getDefinitions();

export {
  createForgeEntry,
  GET_DASHBOARD_DATA_KEY,
  type CreateForgeEntryOptions,
  type ForgeRequestJiraSendFn,
  type ForgeResolverFn,
  type ForgeResolverInstanceLike,
  type ForgeResolverRequestLike,
};
