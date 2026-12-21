/**
 * backend/src/forgeEntry.ts
 * ----------------------------------------------------------------------------
 * Offline, dependency-injected Forge resolver entry builder for `jira:projectPage`.
 *
 * STRICT STATUS & GUARANTEES:
 * - ZERO @forge/* imports (Forge SDK packages are not installed yet).
 * - Dependency-injected `routes`, `requestJira`, and `createResolver` so no
 *   fake Forge SDK substitute is ever fabricated.
 * - Registers ONLY the read-only `getDashboardData` resolver.
 * - Defense in depth: validates `req.context.extension.project.key` using the
 *   shared `parseProjectKey` contract and blocks mismatched `payload.projectKey`
 *   queries before calling Jira transport.
 *
 * Once `forge create` + SDK install are explicitly approved, `src/index.ts`
 * will pass the real `@forge/resolver` instance and
 * `api.asUser().requestJira` + `route` tagged template literals into this builder.
 */

import { parseProjectKey } from '../../src/utils/projectKey.ts';
import type { JiraDashboardOptions } from './dashboardService.ts';
import {
  createForgeJiraClient,
  type ForgeRequestInit,
  type ForgeResponseLike,
} from './forgeJiraClient.ts';
import {
  createAllowlistedRequestJira,
  type ForgeRouteTable,
} from './forgeRouteAllowlist.ts';
import {
  createResolverHandlers,
  type ResolverResult,
} from './resolverHandlers.ts';
import type { JiraDashboardPayload } from '../../src/types/index.ts';

export const GET_DASHBOARD_DATA_KEY = 'getDashboardData';

export interface ForgeResolverRequestLike {
  readonly payload?: unknown;
  readonly context?: unknown;
}

export type ForgeResolverFn<TResult = unknown> = (
  req: ForgeResolverRequestLike
) => Promise<TResult>;

export interface ForgeResolverInstanceLike {
  define(functionKey: string, handler: ForgeResolverFn): unknown;
  getDefinitions(): unknown;
}

export type ForgeRequestJiraSendFn<TRoute> = (
  route: TRoute,
  init: ForgeRequestInit
) => Promise<ForgeResponseLike>;

export interface CreateForgeEntryOptions<TRoute> {
  /** Pre-built Forge `Route` objects (`route\`/rest/api/3/field\``, etc.). */
  readonly routes: ForgeRouteTable<TRoute>;
  /** Server-side transport wrapping `api.asUser().requestJira`. */
  readonly requestJira: ForgeRequestJiraSendFn<TRoute>;
  /** Factory returning a `@forge/resolver` `Resolver` instance. */
  readonly createResolver: () => ForgeResolverInstanceLike;
  /** Optional deterministic options (e.g., `referenceDate` for tests). */
  readonly dashboardOptions?: JiraDashboardOptions;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Fails closed when validating `req.context.extension.project.key`:
 * - Missing, malformed, or incomplete `req.context`, `extension`, `project`, or
 *   `project.key` ALWAYS returns a structured `INVALID_CONTEXT` error.
 * - If payload omits `projectKey`, safely fills it from the valid host context.
 * - If payload supplies `projectKey` that is invalid or differs from context,
 *   rejects with `INVALID_INPUT` before calling Jira transport.
 */
function scopePayloadToProjectContext(
  rawPayload: unknown,
  rawContext: unknown
):
  | { readonly ok: true; readonly payload: Record<string, unknown> }
  | { readonly ok: false; readonly error: ResolverResult<JiraDashboardPayload> } {
  const payloadObj: Record<string, unknown> = isPlainRecord(rawPayload)
    ? { ...rawPayload }
    : {};

  if (!isPlainRecord(rawContext)) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: 'INVALID_CONTEXT',
          message: 'Jira project context is missing or invalid.',
        },
      },
    };
  }

  const extension = rawContext.extension;
  if (!isPlainRecord(extension)) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: 'INVALID_CONTEXT',
          message: 'Jira project context is missing extension metadata.',
        },
      },
    };
  }

  if (!('project' in extension) || !isPlainRecord(extension.project)) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: 'INVALID_CONTEXT',
          message: 'Jira project context is missing project metadata.',
        },
      },
    };
  }

  const parsedContextKey = parseProjectKey(extension.project.key);
  if (!parsedContextKey.ok) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: 'INVALID_CONTEXT',
          message: 'Jira project context contains a missing or invalid project key.',
        },
      },
    };
  }

  if (payloadObj.projectKey === undefined || payloadObj.projectKey === null || payloadObj.projectKey === '') {
    payloadObj.projectKey = parsedContextKey.value;
    return { ok: true, payload: payloadObj };
  }

  const parsedPayloadKey = parseProjectKey(payloadObj.projectKey);
  if (!parsedPayloadKey.ok) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: parsedPayloadKey.code,
          message: parsedPayloadKey.message,
        },
      },
    };
  }

  if (parsedPayloadKey.value !== parsedContextKey.value) {
    return {
      ok: false,
      error: {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Requested project key does not match the active Jira project page.',
        },
      },
    };
  }

  payloadObj.projectKey = parsedContextKey.value;
  return { ok: true, payload: payloadObj };
}

/**
 * Wires the complete read-only backend stack into a Forge-compatible Resolver
 * instance without importing `@forge/api` or `@forge/resolver` directly.
 */
export function createForgeEntry<TRoute>(options: CreateForgeEntryOptions<TRoute>) {
  if (!isPlainRecord(options) || typeof options.createResolver !== 'function') {
    throw new TypeError('createForgeEntry requires a createResolver factory function.');
  }

  const allowlistedRequestJira = createAllowlistedRequestJira(
    options.routes,
    options.requestJira
  );
  const jiraClient = createForgeJiraClient(allowlistedRequestJira);
  const handlers = createResolverHandlers(jiraClient, options.dashboardOptions);
  const resolver = options.createResolver();

  const getDashboardDataHandler: ForgeResolverFn<ResolverResult<JiraDashboardPayload>> =
    async (req: ForgeResolverRequestLike = {}) => {
      const scoped = scopePayloadToProjectContext(req.payload, req.context);
      if (!scoped.ok) {
        return scoped.error;
      }

      return handlers.getDashboardData({ payload: scoped.payload });
    };

  // Register strictly read-only dashboard resolver (zero write handlers).
  resolver.define(GET_DASHBOARD_DATA_KEY, getDashboardDataHandler);

  return {
    handler: resolver.getDefinitions(),
    getDashboardDataHandler,
  };
}
