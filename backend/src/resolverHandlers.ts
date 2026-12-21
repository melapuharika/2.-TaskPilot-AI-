/**
 * backend/src/resolverHandlers.ts
 * ----------------------------------------------------------------------------
 * Framework-independent resolver handlers returning structured, sanitized
 * success/error envelopes suitable for future @forge/resolver registration.
 *
 * ZERO @forge/* imports and ZERO network calls live in this file.
 */

import type {
  ResolverErrorPayload,
  ResolverResult,
} from '../../src/types/index.ts';
import {
  getJiraDashboardData,
  type JiraDashboardOptions,
  type JiraDashboardResponse,
} from './dashboardService.ts';
import { JiraServiceError, type JiraClient } from './jiraClient.ts';
import {
  validateNextPageToken,
  validatePageLimit,
  validateProjectKey,
} from './validation.ts';

export type { ResolverErrorPayload, ResolverResult };

export interface ResolverRequestLike {
  payload?: unknown;
}

const GENERIC_ERROR_MESSAGE = 'An unexpected error occurred while reading Jira data.';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toSafeErrorEnvelope(err: unknown): { ok: false; error: ResolverErrorPayload } {
  if (err instanceof JiraServiceError) {
    const error: ResolverErrorPayload = {
      code: err.code,
      message: err.message,
    };
    if (err.status !== undefined) {
      error.status = err.status;
    }
    return { ok: false, error };
  }

  // Never leak raw error messages, stacks, tokens, or non-Error thrown values.
  return {
    ok: false,
    error: {
      code: 'UPSTREAM_ERROR',
      message: GENERIC_ERROR_MESSAGE,
    },
  };
}

/**
 * Creates framework-independent resolver handlers bound to an injected JiraClient.
 * In a future Forge step, `backend/src/index.ts` will register these handlers
 * with `@forge/resolver`.
 */
export function createResolverHandlers(
  client: JiraClient,
  defaultOptions: JiraDashboardOptions = {}
) {
  return {
    async getDashboardData(
      req: ResolverRequestLike = {}
    ): Promise<ResolverResult<JiraDashboardResponse>> {
      try {
        if (!isPlainRecord(req.payload)) {
          throw new JiraServiceError(
            'INVALID_INPUT',
            'Request payload must be an object containing projectKey.'
          );
        }

        // Validate inputs upfront using validation.ts before calling Jira services.
        const projectKey = validateProjectKey(req.payload.projectKey);
        const limit = validatePageLimit(req.payload.limit);
        const nextPageToken = validateNextPageToken(req.payload.nextPageToken);

        const data = await getJiraDashboardData(
          client,
          { projectKey, limit, nextPageToken },
          defaultOptions
        );

        return { ok: true, data };
      } catch (err) {
        return toSafeErrorEnvelope(err);
      }
    },
  };
}
