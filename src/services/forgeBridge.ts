/**
 * TaskPilot AI — Offline Forge Bridge Abstraction (forgeBridge.ts)
 * ----------------------------------------------------------------------------
 * Forge-independent bridge wrapper using dependency injection (`getContext` and
 * `invoke`) so future `@forge/bridge` integration can plug in without adding
 * unresolved `@forge/*` imports or affecting standalone Demo Mode.
 *
 * Strict guarantees:
 * - ZERO @forge/bridge imports, ZERO fetch()/axios calls, ZERO fake app IDs.
 * - Reuses shared `parseProjectKey` from `src/utils/projectKey.ts`.
 * - Outside Forge (no bridge injected): returns `{ mode: 'standalone' }` so
 *   existing Demo Mode remains completely unchanged.
 * - Inside Forge (bridge injected): missing, invalid, or failing context ALWAYS
 *   produces an honest `{ mode: 'jira-error', ... }` result — NEVER falls back
 *   silently to Demo sample data and NEVER leaks raw exceptions/secrets.
 * - Strictly read-only (delegates to `createJiraDataSource`).
 */

import { parseProjectKey } from '../utils/projectKey.ts';
import type { TaskPilotDataSource } from './dataSource.ts';
import { createJiraDataSource } from './jiraDataSource.ts';
import type { InvokeResolverFn } from './jiraService.ts';

export type GetForgeContextFn = () => Promise<unknown>;

export interface ForgeBridgeAdapter {
  readonly getContext: GetForgeContextFn;
  readonly invoke: InvokeResolverFn;
}

export interface ResolveForgeRuntimeOptions {
  readonly limit?: number;
  readonly nextPageToken?: string;
}

export type ForgeContextErrorCode =
  | 'INVALID_CONTEXT'
  | 'INVALID_INPUT'
  | 'BRIDGE_ERROR';

export type ForgeContextResolution =
  | { readonly mode: 'standalone' }
  | {
      readonly mode: 'jira';
      readonly projectKey: string;
      readonly dataSource: TaskPilotDataSource;
    }
  | {
      readonly mode: 'jira-error';
      readonly code: ForgeContextErrorCode;
      readonly message: string;
    };

export type ProjectContextExtractionResult =
  | { readonly ok: true; readonly projectKey: string }
  | {
      readonly ok: false;
      readonly code: 'INVALID_CONTEXT' | 'INVALID_INPUT';
      readonly message: string;
    };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Extracts and validates `context.extension.project.key` from a `jira:projectPage`
 * Forge context payload without echoing untrusted values back in error messages.
 */
export function extractProjectKeyFromForgeContext(
  rawContext: unknown
): ProjectContextExtractionResult {
  if (!isPlainRecord(rawContext)) {
    return {
      ok: false,
      code: 'INVALID_CONTEXT',
      message: 'Jira project context is missing or invalid.',
    };
  }

  const extension = rawContext.extension;
  if (!isPlainRecord(extension)) {
    return {
      ok: false,
      code: 'INVALID_CONTEXT',
      message: 'Jira project context is missing extension metadata.',
    };
  }

  const project = extension.project;
  if (!isPlainRecord(project)) {
    return {
      ok: false,
      code: 'INVALID_CONTEXT',
      message: 'Jira project context is missing project metadata.',
    };
  }

  const parsed = parseProjectKey(project.key);
  if (!parsed.ok) {
    return {
      ok: false,
      code: parsed.code,
      message: parsed.message,
    };
  }

  return { ok: true, projectKey: parsed.value };
}

/**
 * Resolves the runtime data source safely:
 * - No bridge supplied (`null` / `undefined`): `{ mode: 'standalone' }` (Demo Mode).
 * - Bridge supplied with valid `jira:projectPage` context: read-only Jira `dataSource`.
 * - Bridge supplied with missing/invalid/throwing context: honest `jira-error` (NO Demo fallback).
 */
export async function resolveForgeRuntime(
  bridge?: ForgeBridgeAdapter | null,
  options: ResolveForgeRuntimeOptions = {}
): Promise<ForgeContextResolution> {
  if (bridge === undefined || bridge === null) {
    return { mode: 'standalone' };
  }

  if (
    !isPlainRecord(bridge) ||
    typeof bridge.getContext !== 'function' ||
    typeof bridge.invoke !== 'function'
  ) {
    return {
      mode: 'jira-error',
      code: 'BRIDGE_ERROR',
      message: 'Forge bridge is unavailable or improperly configured.',
    };
  }

  let rawContext: unknown;
  try {
    rawContext = await bridge.getContext();
  } catch {
    // Never expose raw bridge/runtime exception details or fall back to Demo data.
    return {
      mode: 'jira-error',
      code: 'BRIDGE_ERROR',
      message: 'Unable to read Jira project context. Please reload the page.',
    };
  }

  const extracted = extractProjectKeyFromForgeContext(rawContext);
  if (!extracted.ok) {
    return {
      mode: 'jira-error',
      code: extracted.code,
      message: extracted.message,
    };
  }

  const dataSource = createJiraDataSource({
    invoke: bridge.invoke,
    projectKey: extracted.projectKey,
    limit: options.limit,
    nextPageToken: options.nextPageToken,
  });

  return {
    mode: 'jira',
    projectKey: extracted.projectKey,
    dataSource,
  };
}
