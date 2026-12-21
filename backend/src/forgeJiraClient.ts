/**
 * backend/src/forgeJiraClient.ts
 * ----------------------------------------------------------------------------
 * Offline, framework-independent implementation of the read-only JiraClient
 * interface using an injected `requestJira` function.
 *
 * Security & strict restrictions:
 * - ZERO @forge/* imports (injected at runtime in a future approved step).
 * - ZERO fetch() / axios calls.
 * - Strictly read-only endpoints only:
 *     • GET  /rest/api/3/field
 *     • POST /rest/api/3/search/jql
 * - Discards error response bodies immediately so raw Jira error payloads or
 *   sensitive details are never forwarded up the stack.
 * - Safely handles empty (204/205) and non-JSON responses without throwing.
 */

import type {
  JiraClient,
  JiraHttpResponse,
  JiraSearchRequest,
} from './jiraClient.ts';

export const JIRA_FIELDS_PATH = '/rest/api/3/field';
export const JIRA_SEARCH_JQL_PATH = '/rest/api/3/search/jql';

export interface ForgeRequestInit {
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface ForgeResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type RequestJiraFn = (
  path: string,
  init: ForgeRequestInit
) => Promise<ForgeResponseLike>;

/**
 * Safely parses a JSON response body.
 * Returns null for empty statuses (204/205) or invalid/non-JSON bodies without
 * throwing or exposing raw response text.
 */
async function safelyParseSuccessJson(response: ForgeResponseLike): Promise<unknown> {
  if (response.status === 204 || response.status === 205) {
    return null;
  }

  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function normalizeResponse(response: ForgeResponseLike): Promise<JiraHttpResponse> {
  const status =
    typeof response.status === 'number' && Number.isFinite(response.status)
      ? response.status
      : 0;
  const ok = response.ok === true && status >= 200 && status < 300;

  // Never parse or propagate raw error bodies from upstream responses.
  if (!ok) {
    return {
      ok: false,
      status,
      data: null,
    };
  }

  const data = await safelyParseSuccessJson(response);
  return {
    ok: true,
    status,
    data,
  };
}

/**
 * Creates a strictly read-only JiraClient backed by an injected requestJira fn.
 * In a future Forge step, the injected function will wrap
 * `api.asUser().requestJira(route`...`, init)`.
 */
export function createForgeJiraClient(requestJira: RequestJiraFn): JiraClient {
  if (typeof requestJira !== 'function') {
    throw new TypeError('createForgeJiraClient requires a requestJira function.');
  }

  return {
    async getFields(): Promise<JiraHttpResponse> {
      const response = await requestJira(JIRA_FIELDS_PATH, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });
      return normalizeResponse(response);
    },

    async searchIssues(request: JiraSearchRequest): Promise<JiraHttpResponse> {
      const bodyPayload: {
        jql: string;
        maxResults: number;
        fields: readonly string[];
        nextPageToken?: string;
      } = {
        jql: request.jql,
        maxResults: request.maxResults,
        fields: [...request.fields],
      };

      if (typeof request.nextPageToken === 'string' && request.nextPageToken.trim()) {
        bodyPayload.nextPageToken = request.nextPageToken.trim();
      }

      const response = await requestJira(JIRA_SEARCH_JQL_PATH, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });
      return normalizeResponse(response);
    },
  };
}
