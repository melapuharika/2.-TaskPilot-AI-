/**
 * TaskPilot AI — Shared Jira Project Key Selection Contract (projectKey.ts)
 * ----------------------------------------------------------------------------
 * Single source of truth for Jira project key validation reused by both the
 * frontend (`jiraService.ts`, `jiraDataSource.ts`) and offline backend
 * (`backend/src/validation.ts`).
 *
 * Strict guarantees:
 * - Zero @forge/* imports, zero network calls, zero invented project keys.
 * - Rejects empty, whitespace-only, internal-whitespace, lowercase,
 *   leading-digit/underscore, unsafe/symbol, excessively long (>20 chars),
 *   and non-string inputs without echoing untrusted values in errors.
 * - Preserves existing backend trim behavior for leading/trailing whitespace
 *   so valid keys like "  ENG_2  " normalize safely to "ENG_2".
 */

export const PROJECT_KEY_MAX_LENGTH = 20;

/**
 * Standard Jira project key format:
 * Starts with uppercase ASCII letter, followed by up to 19 uppercase letters,
 * digits, or underscores.
 */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,19}$/;

export interface ProjectKeySelection {
  readonly projectKey: string;
  readonly source: 'user-input';
}

export type ProjectKeyValidationResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly code: 'INVALID_INPUT'; readonly message: string };

export type ProjectKeySelectionResult =
  | { readonly ok: true; readonly selection: ProjectKeySelection }
  | { readonly ok: false; readonly code: 'INVALID_INPUT'; readonly message: string };

/**
 * Validates a Jira project key without throwing.
 * Never echoes invalid untrusted values back inside the error message.
 */
export function parseProjectKey(raw: unknown): ProjectKeyValidationResult {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Project key must be a valid string.',
    };
  }

  const trimmed = raw.trim();
  if (!PROJECT_KEY_PATTERN.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message:
        'Project key must start with an uppercase letter and contain only A-Z, 0-9, or _ (max 20 characters).',
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Validates raw user input and returns a frozen `ProjectKeySelection` contract
 * object on success. Does not invent or guess missing project keys.
 */
export function createProjectKeySelection(raw: unknown): ProjectKeySelectionResult {
  const parsed = parseProjectKey(raw);
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    selection: Object.freeze({
      projectKey: parsed.value,
      source: 'user-input' as const,
    }),
  };
}
