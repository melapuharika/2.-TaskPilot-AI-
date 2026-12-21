/**
 * backend/src/jiraClient.ts
 * ----------------------------------------------------------------------------
 * Framework-independent, strictly READ-ONLY Jira client interface and safe
 * error types for future Atlassian Forge resolver integration.
 *
 * ZERO @forge/* imports and ZERO live network calls live in this file.
 * In a later approved step, a Forge adapter will implement `JiraClient` using
 * `api.asUser().requestJira(route`...`)`.
 */

import type { ResolverErrorCode } from '../../src/types/index.ts';

export type JiraClientErrorCode = ResolverErrorCode;

/**
 * Safe application error returned by the backend service.
 * Only holds sanitized user-facing messages — never raw stack traces,
 * credentials, tokens, or internal Jira error payloads.
 */
export class JiraServiceError extends Error {
  readonly code: JiraClientErrorCode;
  readonly status?: number;

  constructor(code: JiraClientErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'JiraServiceError';
    this.code = code;
    this.status = status;
  }
}

export interface JiraHttpResponse {
  ok: boolean;
  status: number;
  data: unknown;
}

export interface JiraSearchRequest {
  jql: string;
  maxResults: number;
  fields: readonly string[];
  nextPageToken?: string;
}

/**
 * Strictly read-only Jira client contract injected into backend services.
 * Intentionally omits any create, update, transition, or delete methods.
 */
export interface JiraClient {
  /** Planned Forge mapping: POST /rest/api/3/search/jql */
  searchIssues(request: JiraSearchRequest): Promise<JiraHttpResponse>;
  /** Planned Forge mapping: GET /rest/api/3/field */
  getFields(): Promise<JiraHttpResponse>;
}
