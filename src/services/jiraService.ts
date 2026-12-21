/**
 * TaskPilot AI — Read-Only Jira Resolver Client Contract (jiraService.ts)
 * ----------------------------------------------------------------------------
 * PLACEHOLDER / DISCONNECTED — NO LIVE JIRA CONNECTION.
 *
 * This module defines a Forge-independent, read-only client wrapper that calls
 * an injected `invoke` function matching the shared `ResolverResult<T>`
 * envelope returned by `backend/src/resolverHandlers.ts`.
 *
 * Strict guarantees:
 * - ZERO @forge/* imports (future Forge step can inject `@forge/bridge`'s `invoke`).
 * - ZERO fetch() / axios calls.
 * - ZERO Jira write/update/delete methods.
 * - ZERO silent fallback to Demo Mode sample data.
 * - Strict runtime validation of resolver envelopes + safe error sanitization.
 */

import { parseProjectKey } from '../utils/projectKey.ts';
import type {
  AttentionRuleId,
  AttentionSeverity,
  IntegrationStatus,
  JiraDashboardPayload,
  ResolverErrorCode,
  ResolverResult,
  TaskPriority,
  TaskStatus,
} from '../types/index.ts';

export const JIRA_INTEGRATION_PLACEHOLDER: IntegrationStatus = {
  mode: 'jira',
  connected: false,
  label: 'Not Connected (Future Phase)',
  siteUrl: null,
  projectKey: null,
  lastSyncedAt: null,
  syncState: 'disconnected',
};

/**
 * Always returns false until real Forge Jira integration is approved and wired.
 */
export function isJiraConnected(): boolean {
  return false;
}

export const GET_DASHBOARD_DATA_RESOLVER_KEY = 'getDashboardData';

export type InvokeResolverFn = (
  functionKey: string,
  payload?: Record<string, unknown>
) => Promise<unknown>;

export interface GetJiraDashboardParams {
  projectKey: string;
  limit?: number;
  nextPageToken?: string;
}

export interface JiraReadOnlyClient {
  getDashboardData(params: GetJiraDashboardParams): Promise<JiraDashboardPayload>;
}

const VALID_ERROR_CODES = new Set<ResolverErrorCode>([
  'INVALID_CONTEXT',
  'INVALID_INPUT',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'MALFORMED_RESPONSE',
  'UPSTREAM_ERROR',
]);

/**
 * Safe frontend error representing a rejected or malformed resolver response.
 * Never holds raw exception messages, stack traces, or upstream bodies.
 */
export class JiraClientError extends Error {
  readonly code: ResolverErrorCode;
  readonly status?: number;

  constructor(code: ResolverErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'JiraClientError';
    this.code = code;
    this.status = status;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const VALID_TASK_STATUSES = new Set<TaskStatus>(['todo', 'in-progress', 'review', 'done']);
const VALID_TASK_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high', 'urgent']);
const VALID_AVAILABILITIES = new Set(['Available', 'Busy', 'Overloaded', 'Unknown']);
const VALID_RULE_IDS = new Set<AttentionRuleId>([
  'overdue',
  'approaching-deadline',
  'stale',
  'blocked',
  'team-overload',
]);
const VALID_SEVERITIES = new Set<AttentionSeverity>(['high', 'medium']);

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string';
}

function isNullableFiniteNumber(value: unknown): boolean {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isValidTaskItem(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    typeof value.key !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.category !== 'string'
  ) {
    return false;
  }
  if (typeof value.status !== 'string' || !VALID_TASK_STATUSES.has(value.status as TaskStatus)) {
    return false;
  }
  if (typeof value.priority !== 'string' || !VALID_TASK_PRIORITIES.has(value.priority as TaskPriority)) {
    return false;
  }
  if (
    !isNullableString(value.assigneeId) ||
    !isNullableFiniteNumber(value.storyPoints) ||
    !isNullableString(value.dueDate) ||
    !isNullableString(value.sprint)
  ) {
    return false;
  }
  return true;
}

function isValidTeamMember(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.initials !== 'string' ||
    typeof value.role !== 'string' ||
    typeof value.avatarColor !== 'string'
  ) {
    return false;
  }
  if (
    !isNullableFiniteNumber(value.capacityHours) ||
    !isNullableFiniteNumber(value.assignedHours) ||
    !isNullableFiniteNumber(value.focusScore)
  ) {
    return false;
  }
  if (
    typeof value.completedThisSprint !== 'number' ||
    !Number.isFinite(value.completedThisSprint) ||
    typeof value.activeTasks !== 'number' ||
    !Number.isFinite(value.activeTasks)
  ) {
    return false;
  }
  if (typeof value.availability !== 'string' || !VALID_AVAILABILITIES.has(value.availability)) {
    return false;
  }
  return true;
}

function isValidAttentionSignal(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.explanation !== 'string' ||
    typeof value.recommendedStep !== 'string'
  ) {
    return false;
  }
  if (typeof value.ruleId !== 'string' || !VALID_RULE_IDS.has(value.ruleId as AttentionRuleId)) {
    return false;
  }
  if (typeof value.severity !== 'string' || !VALID_SEVERITIES.has(value.severity as AttentionSeverity)) {
    return false;
  }
  if (!isPlainRecord(value.evidence)) return false;
  return true;
}

function isValidDashboardPayload(value: unknown): value is JiraDashboardPayload {
  if (!isPlainRecord(value)) return false;

  if (typeof value.projectKey !== 'string' || !value.projectKey.trim()) return false;
  if (!Array.isArray(value.tasks) || !value.tasks.every(isValidTaskItem)) return false;
  if (!Array.isArray(value.teamMembers) || !value.teamMembers.every(isValidTeamMember)) return false;
  if (
    !Array.isArray(value.attentionSignals) ||
    !value.attentionSignals.every(isValidAttentionSignal)
  ) {
    return false;
  }
  if (value.nextPageToken !== null && typeof value.nextPageToken !== 'string') return false;
  if (typeof value.truncated !== 'boolean') return false;

  if (!isPlainRecord(value.discoveredFields)) return false;
  const { storyPointsFieldId, flaggedFieldId } = value.discoveredFields;
  if (storyPointsFieldId !== null && typeof storyPointsFieldId !== 'string') return false;
  if (flaggedFieldId !== null && typeof flaggedFieldId !== 'string') return false;

  if (!isPlainRecord(value.meta)) return false;
  if (value.meta.mode !== 'jira' || value.meta.readOnly !== true) return false;
  if (typeof value.meta.fetchedAt !== 'string') return false;
  if (typeof value.meta.requestedLimit !== 'number' || !Number.isFinite(value.meta.requestedLimit)) {
    return false;
  }

  return true;
}

function unwrapResolverEnvelope<T>(
  rawEnvelope: unknown,
  validateData: (value: unknown) => value is T
): T {
  if (!isPlainRecord(rawEnvelope) || typeof rawEnvelope.ok !== 'boolean') {
    throw new JiraClientError(
      'MALFORMED_RESPONSE',
      'Received an invalid response envelope from the Jira resolver.'
    );
  }

  const envelope = rawEnvelope as ResolverResult<unknown>;

  if (envelope.ok === false) {
    if (!isPlainRecord(envelope.error)) {
      throw new JiraClientError(
        'MALFORMED_RESPONSE',
        'Received an invalid error response from the Jira resolver.'
      );
    }

    const { code, message, status } = envelope.error;
    if (
      typeof code !== 'string' ||
      !VALID_ERROR_CODES.has(code as ResolverErrorCode) ||
      typeof message !== 'string' ||
      !message.trim()
    ) {
      throw new JiraClientError(
        'MALFORMED_RESPONSE',
        'Received an invalid error payload from the Jira resolver.'
      );
    }

    const safeStatus =
      typeof status === 'number' && Number.isFinite(status) ? status : undefined;

    throw new JiraClientError(code as ResolverErrorCode, message, safeStatus);
  }

  if (!validateData(envelope.data)) {
    throw new JiraClientError(
      'MALFORMED_RESPONSE',
      'Received an unexpected data payload from the Jira resolver.'
    );
  }

  return envelope.data;
}

/**
 * Creates a strictly read-only frontend client bound to an injected resolver
 * invocation function. In a future approved Forge step, `@forge/bridge`'s
 * `invoke` can be passed in without coupling this module to Forge packages.
 */
export function createJiraResolverClient(invoke: InvokeResolverFn): JiraReadOnlyClient {
  if (typeof invoke !== 'function') {
    throw new TypeError('createJiraResolverClient requires an invoke function.');
  }

  return {
    async getDashboardData(params: GetJiraDashboardParams): Promise<JiraDashboardPayload> {
      // Validate projectKey strictly on the client BEFORE calling invoke.
      const parsedKey = parseProjectKey(params?.projectKey);
      if (!parsedKey.ok) {
        throw new JiraClientError(parsedKey.code, parsedKey.message);
      }

      const payload: Record<string, unknown> = {
        projectKey: parsedKey.value,
      };
      if (params.limit !== undefined) {
        payload.limit = params.limit;
      }
      if (typeof params.nextPageToken === 'string' && params.nextPageToken.trim()) {
        payload.nextPageToken = params.nextPageToken.trim();
      }

      let rawEnvelope: unknown;
      try {
        rawEnvelope = await invoke(GET_DASHBOARD_DATA_RESOLVER_KEY, payload);
      } catch (err) {
        if (err instanceof Error && err.name === 'BridgeTimeoutError') {
          throw new JiraClientError(
            'UPSTREAM_ERROR',
            'Jira request timed out. Please try again.'
          );
        }
        // Never expose raw bridge/runtime exceptions, stacks, or secrets.
        throw new JiraClientError(
          'UPSTREAM_ERROR',
          'Unable to reach the Jira resolver right now. Please try again.'
        );
      }

      return unwrapResolverEnvelope(rawEnvelope, isValidDashboardPayload);
    },
  };
}
