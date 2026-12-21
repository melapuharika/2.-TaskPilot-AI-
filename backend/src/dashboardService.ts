/**
 * backend/src/dashboardService.ts
 * ----------------------------------------------------------------------------
 * Offline, framework-independent backend service for future Forge resolvers.
 *
 * - Receives a `JiraClient` via dependency injection (ZERO network calls here).
 * - Reuses existing pure frontend modules directly (zero logic duplication!):
 *     • src/services/jiraMapper.ts
 *     • src/services/attentionRadar.ts
 * - Validates project keys and pagination limits before calling Jira.
 * - Maps errors safely without exposing internal tokens, raw bodies, or stacks.
 * - Never invents TeamMember capacityHours, assignedHours, or focusScore.
 */

import { evaluateTeamAttention } from '../../src/services/attentionRadar.ts';
import {
  mapJiraIssueToTask,
  mapJiraUserToMemberSummary,
  type JiraIssueLike,
} from '../../src/services/jiraMapper.ts';
import type {
  JiraDashboardPayload,
  TaskItem,
  TeamMember,
} from '../../src/types/index.ts';
import { JiraServiceError, type JiraClient, type JiraHttpResponse } from './jiraClient.ts';
import {
  buildProjectJql,
  validateNextPageToken,
  validatePageLimit,
  validateProjectKey,
} from './validation.ts';

export interface GetJiraDashboardInput {
  projectKey: unknown;
  limit?: unknown;
  nextPageToken?: unknown;
}

export interface JiraDashboardOptions {
  /** Explicit reference date for deterministic Attention Radar calculations. */
  referenceDate?: Date | string;
}

export type JiraDashboardResponse = JiraDashboardPayload;

const BASE_ISSUE_FIELDS = [
  'summary',
  'description',
  'status',
  'priority',
  'assignee',
  'duedate',
  'updated',
  'issuetype',
  'project',
  'labels',
  'components',
  'issuelinks',
] as const;

const AVATAR_PALETTE = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#db2777',
  '#d97706',
  '#7c3aed',
];

function assertOkResponse(response: JiraHttpResponse, contextLabel: string): void {
  if (response.ok && response.status >= 200 && response.status < 300) {
    return;
  }

  if (response.status === 401) {
    throw new JiraServiceError(
      'UNAUTHORIZED',
      'Jira authentication is required to read workspace data.',
      401
    );
  }
  if (response.status === 403) {
    throw new JiraServiceError(
      'FORBIDDEN',
      `You do not have permission to read ${contextLabel} in Jira.`,
      403
    );
  }
  if (response.status === 404) {
    throw new JiraServiceError(
      'NOT_FOUND',
      `The requested Jira ${contextLabel} was not found.`,
      404
    );
  }
  if (response.status === 429) {
    throw new JiraServiceError(
      'RATE_LIMITED',
      'Jira rate limit reached. Please wait a moment and try again.',
      429
    );
  }

  throw new JiraServiceError(
    'UPSTREAM_ERROR',
    `Unable to read ${contextLabel} from Jira right now.`,
    response.status
  );
}

interface DiscoveredFields {
  storyPointsFieldId: string | null;
  flaggedFieldId: string | null;
}

function discoverCustomFields(rawData: unknown): DiscoveredFields {
  if (!Array.isArray(rawData)) {
    throw new JiraServiceError(
      'MALFORMED_RESPONSE',
      'Jira returned an unexpected format for field metadata.'
    );
  }

  let storyPointsFieldId: string | null = null;
  let flaggedFieldId: string | null = null;

  for (const entry of rawData) {
    if (!entry || typeof entry !== 'object') continue;
    const field = entry as { id?: unknown; name?: unknown };
    const id = typeof field.id === 'string' && field.id.trim() ? field.id.trim() : null;
    const name = typeof field.name === 'string' ? field.name.trim().toLowerCase() : '';
    if (!id || !name) continue;

    if (!storyPointsFieldId && (name === 'story points' || name === 'story point estimate')) {
      storyPointsFieldId = id;
    }
    if (!flaggedFieldId && name === 'flagged') {
      flaggedFieldId = id;
    }
  }

  return { storyPointsFieldId, flaggedFieldId };
}

function pickAvatarColor(accountId: string): string {
  let hash = 0;
  for (let i = 0; i < accountId.length; i += 1) {
    hash = (hash + accountId.charCodeAt(i)) % AVATAR_PALETTE.length;
  }
  return AVATAR_PALETTE[hash];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Fetches, validates, normalizes, and analyzes Jira project data strictly
 * read-only using the injected `JiraClient`.
 */
export async function getJiraDashboardData(
  client: JiraClient,
  input: GetJiraDashboardInput,
  options: JiraDashboardOptions = {}
): Promise<JiraDashboardResponse> {
  const projectKey = validateProjectKey(input.projectKey);
  const requestedLimit = validatePageLimit(input.limit);
  const nextPageToken = validateNextPageToken(input.nextPageToken);
  const jql = buildProjectJql(projectKey);

  // 1. Discover site-specific Story Points & Flagged fields dynamically
  const fieldsResponse = await client.getFields();
  assertOkResponse(fieldsResponse, 'field metadata');
  const discoveredFields = discoverCustomFields(fieldsResponse.data);

  const requestedFields: string[] = [...BASE_ISSUE_FIELDS];
  if (discoveredFields.storyPointsFieldId) {
    requestedFields.push(discoveredFields.storyPointsFieldId);
  }
  if (discoveredFields.flaggedFieldId) {
    requestedFields.push(discoveredFields.flaggedFieldId);
  }

  // 2. Search read-only Jira issues (token-based pagination)
  const searchResponse = await client.searchIssues({
    jql,
    maxResults: requestedLimit,
    fields: requestedFields,
    nextPageToken,
  });
  assertOkResponse(searchResponse, 'project issues');

  if (!isPlainRecord(searchResponse.data) || !Array.isArray(searchResponse.data.issues)) {
    throw new JiraServiceError(
      'MALFORMED_RESPONSE',
      'Jira returned an unexpected format for issue search results.'
    );
  }

  const rawIssues = searchResponse.data.issues;
  const responseNextToken =
    typeof searchResponse.data.nextPageToken === 'string' &&
    searchResponse.data.nextPageToken.trim()
      ? searchResponse.data.nextPageToken.trim()
      : null;
  const responseIsLast =
    typeof searchResponse.data.isLast === 'boolean'
      ? searchResponse.data.isLast
      : undefined;
  const effectiveNextPageToken = responseIsLast === true ? null : responseNextToken;
  const truncated = responseIsLast === false || effectiveNextPageToken !== null;

  const tasks: TaskItem[] = [];
  const memberAccumulator = new Map<
    string,
    { id: string; name: string; initials: string; completed: number; active: number }
  >();

  for (const rawIssue of rawIssues) {
    if (!isPlainRecord(rawIssue)) {
      throw new JiraServiceError(
        'MALFORMED_RESPONSE',
        'Jira returned a malformed issue item.'
      );
    }

    const issueLike = rawIssue as JiraIssueLike;
    const mappedTask = mapJiraIssueToTask(issueLike, {
      storyPointsFieldId: discoveredFields.storyPointsFieldId ?? undefined,
      flaggedFieldId: discoveredFields.flaggedFieldId ?? undefined,
    });
    tasks.push(mappedTask);

    // Track assignee stats honestly WITHOUT inventing capacityHours or focusScore
    const assignee = isPlainRecord(issueLike.fields) ? issueLike.fields.assignee : null;
    if (assignee && typeof assignee.accountId === 'string' && assignee.accountId.trim()) {
      const summary = mapJiraUserToMemberSummary(assignee);
      const existing = memberAccumulator.get(summary.id) ?? {
        id: summary.id,
        name: summary.name,
        initials: summary.initials,
        completed: 0,
        active: 0,
      };
      if (mappedTask.status === 'done') {
        existing.completed += 1;
      } else {
        existing.active += 1;
      }
      memberAccumulator.set(summary.id, existing);
    }
  }

  const teamMembers: TeamMember[] = Array.from(memberAccumulator.values()).map((entry) => ({
    id: entry.id,
    name: entry.name,
    initials: entry.initials,
    role: 'Jira Member',
    avatarColor: pickAvatarColor(entry.id),
    capacityHours: null,
    assignedHours: null,
    completedThisSprint: entry.completed,
    activeTasks: entry.active,
    focusScore: null,
    availability: 'Unknown',
  }));

  const referenceDate = options.referenceDate ?? new Date();
  const attentionSignals = evaluateTeamAttention(tasks, teamMembers, { referenceDate });

  const fetchedAt =
    referenceDate instanceof Date
      ? referenceDate.toISOString()
      : !Number.isNaN(new Date(referenceDate).getTime())
      ? new Date(referenceDate).toISOString()
      : new Date().toISOString();

  return {
    projectKey,
    tasks,
    teamMembers,
    attentionSignals,
    nextPageToken: effectiveNextPageToken,
    truncated,
    discoveredFields,
    meta: {
      mode: 'jira',
      readOnly: true,
      fetchedAt,
      requestedLimit,
    },
  };
}
