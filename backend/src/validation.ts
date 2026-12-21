/**
 * backend/src/validation.ts
 * ----------------------------------------------------------------------------
 * Pure input validation helpers preventing invalid or injected JQL values and
 * bounding pagination limits before any Jira query is issued.
 */

import {
  parseProjectKey,
  PROJECT_KEY_MAX_LENGTH,
  PROJECT_KEY_PATTERN,
} from '../../src/utils/projectKey.ts';
import { JiraServiceError } from './jiraClient.ts';

export { PROJECT_KEY_MAX_LENGTH, PROJECT_KEY_PATTERN };

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

/**
 * Validates and normalizes a Jira project key using the shared contract in
 * `src/utils/projectKey.ts` (rejects empty values, lowercase-only unnormalized
 * injection attempts, internal spaces, quotes, symbols, or >20 chars).
 */
export function validateProjectKey(raw: unknown): string {
  const result = parseProjectKey(raw);
  if (!result.ok) {
    throw new JiraServiceError(result.code, result.message);
  }
  return result.value;
}

/**
 * Validates a pagination limit (defaults to 50 when omitted).
 * Allows integers from 1 through 100 inclusive.
 */
export function validatePageLimit(raw: unknown): number {
  if (raw === undefined || raw === null) {
    return DEFAULT_PAGE_LIMIT;
  }

  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new JiraServiceError(
      'INVALID_INPUT',
      'Pagination limit must be a whole number between 1 and 100.'
    );
  }

  if (raw < 1 || raw > MAX_PAGE_LIMIT) {
    throw new JiraServiceError(
      'INVALID_INPUT',
      `Pagination limit must be between 1 and ${MAX_PAGE_LIMIT}.`
    );
  }

  return raw;
}

/**
 * Validates an optional opaque pagination token.
 */
export function validateNextPageToken(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  if (typeof raw !== 'string' || raw.length > 2048) {
    throw new JiraServiceError('INVALID_INPUT', 'Pagination token is invalid.');
  }
  return raw;
}

/**
 * Builds a safe, read-only JQL query scoped to a validated project key.
 */
export function buildProjectJql(projectKey: string): string {
  const safeKey = validateProjectKey(projectKey);
  return `project = "${safeKey}" ORDER BY updated DESC`;
}
