/**
 * backend/src/forgeRouteAllowlist.ts
 * ----------------------------------------------------------------------------
 * Offline, framework-independent route allowlist mapping ONLY the approved
 * read-only Jira REST API v3 constants to pre-built Forge Route objects.
 *
 * Security & strict guarantees:
 * - ZERO @forge/* imports and ZERO network calls.
 * - Allows ONLY:
 *     • GET  /rest/api/3/field
 *     • POST /rest/api/3/search/jql
 * - Rejects unknown paths, path variations, wrong/write HTTP methods,
 *   prototype keys, and malformed inputs before any request function runs.
 * - Never passes raw user-provided strings into Forge route template literals.
 * - Compatible with a future Forge entry passing:
 *     { fields: route`/rest/api/3/field`, searchJql: route`/rest/api/3/search/jql` }
 */

import {
  JIRA_FIELDS_PATH,
  JIRA_SEARCH_JQL_PATH,
  type ForgeRequestInit,
  type ForgeResponseLike,
  type RequestJiraFn,
} from './forgeJiraClient.ts';
import { JiraServiceError } from './jiraClient.ts';

export type AllowedJiraRouteKey = 'fields' | 'searchJql';
export type AllowedJiraMethod = 'GET' | 'POST';

export interface AllowedJiraRouteEntry {
  readonly routeKey: AllowedJiraRouteKey;
  readonly method: AllowedJiraMethod;
  readonly path: string;
}

/**
 * Pre-built route objects keyed by logical allowlist ID.
 * In a future Forge runtime entry, supply objects created with `@forge/api`'s
 * `route` tagged template literal (never dynamic strings).
 */
export interface ForgeRouteTable<TRoute> {
  readonly fields: TRoute;
  readonly searchJql: TRoute;
}

const FIELDS_ENTRY: AllowedJiraRouteEntry = Object.freeze({
  routeKey: 'fields',
  method: 'GET',
  path: JIRA_FIELDS_PATH,
});

const SEARCH_JQL_ENTRY: AllowedJiraRouteEntry = Object.freeze({
  routeKey: 'searchJql',
  method: 'POST',
  path: JIRA_SEARCH_JQL_PATH,
});

/**
 * Exact-match Map prevents prototype pollution, trailing slashes, query strings,
 * path traversal, case variations, whitespace padding, and write methods.
 */
const ALLOWED_ROUTES = new Map<string, AllowedJiraRouteEntry>([
  [`GET ${JIRA_FIELDS_PATH}`, FIELDS_ENTRY],
  [`POST ${JIRA_SEARCH_JQL_PATH}`, SEARCH_JQL_ENTRY],
]);

export const APPROVED_JIRA_ROUTES: readonly AllowedJiraRouteEntry[] = Object.freeze([
  FIELDS_ENTRY,
  SEARCH_JQL_ENTRY,
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Strictly validates `(path, method)` against the read-only Jira allowlist.
 * Throws a sanitized `JiraServiceError('INVALID_INPUT', ...)` without echoing
 * untrusted input values back into error messages.
 */
export function resolveAllowedJiraRoute(
  path: unknown,
  method: unknown
): AllowedJiraRouteEntry {
  if (typeof path !== 'string' || typeof method !== 'string') {
    throw new JiraServiceError(
      'INVALID_INPUT',
      'Jira route path and HTTP method must be valid strings.'
    );
  }

  // Exact match only (no trim, lowercase, or URL normalization).
  const lookupKey = `${method} ${path}`;
  const entry = ALLOWED_ROUTES.get(lookupKey);
  if (!entry) {
    throw new JiraServiceError(
      'INVALID_INPUT',
      'Requested Jira endpoint or HTTP method is not permitted by the read-only allowlist.'
    );
  }

  return entry;
}

/**
 * Wraps a Forge-compatible `send(routeObj, init)` function into a `RequestJiraFn`
 * that accepts only exact approved `(method, path)` pairs and forwards ONLY the
 * corresponding pre-built route object from `routes` — never the raw path string.
 */
export function createAllowlistedRequestJira<TRoute>(
  routes: ForgeRouteTable<TRoute>,
  send: (route: TRoute, init: ForgeRequestInit) => Promise<ForgeResponseLike>
): RequestJiraFn {
  if (
    !isPlainRecord(routes) ||
    !Object.prototype.hasOwnProperty.call(routes, 'fields') ||
    !Object.prototype.hasOwnProperty.call(routes, 'searchJql') ||
    routes.fields === null ||
    routes.fields === undefined ||
    routes.searchJql === null ||
    routes.searchJql === undefined
  ) {
    throw new TypeError(
      'createAllowlistedRequestJira requires a routes table with non-empty fields and searchJql entries.'
    );
  }

  if (typeof send !== 'function') {
    throw new TypeError('createAllowlistedRequestJira requires a send function.');
  }

  const frozenRoutes: ForgeRouteTable<TRoute> = Object.freeze({
    fields: routes.fields,
    searchJql: routes.searchJql,
  });

  return async (path: string, init: ForgeRequestInit): Promise<ForgeResponseLike> => {
    if (!isPlainRecord(init)) {
      throw new JiraServiceError(
        'INVALID_INPUT',
        'Jira request options must be a valid object.'
      );
    }

    const entry = resolveAllowedJiraRoute(path, init.method);
    const routeObject = frozenRoutes[entry.routeKey];

    return send(routeObject, {
      method: entry.method,
      ...(init.headers !== undefined ? { headers: { ...init.headers } } : {}),
      ...(init.body !== undefined ? { body: init.body } : {}),
    });
  };
}
