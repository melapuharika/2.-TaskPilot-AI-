/**
 * TaskPilot AI — Pure Jira Mapper (jiraMapper.ts)
 * ----------------------------------------------------------------------------
 * Pure transformation helpers that convert Jira Cloud issue-like payloads into
 * TaskPilot AI's normalized TaskItem type (and honest Jira user summaries).
 *
 * Strictly offline & side-effect free:
 * - Zero network calls.
 * - Zero @forge/* imports.
 * - Never invents unavailable values (missing dueDate -> null, missing story
 *   points field -> null, Jira user capacityHours/focusScore -> null).
 * - Never guesses blockers from free-text summaries or descriptions.
 */

import type {
  JiraStatusCategory,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../types/index.ts';

/** Minimal Atlassian Document Format (ADF) node shape. */
export interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
}

export interface JiraStatusLike {
  name?: string | null;
  statusCategory?: {
    key?: string | null;
    name?: string | null;
  } | null;
}

export interface JiraIssueLinkLike {
  type?: {
    name?: string | null;
    inward?: string | null;
    outward?: string | null;
  } | null;
  inwardIssue?: {
    key?: string | null;
    fields?: {
      status?: JiraStatusLike | null;
    } | null;
  } | null;
}

export interface JiraUserLike {
  accountId?: string | null;
  displayName?: string | null;
}

export interface JiraIssueLike {
  id?: string | null;
  key?: string | null;
  fields?: Record<string, unknown> & {
    summary?: string | null;
    description?: unknown;
    status?: JiraStatusLike | null;
    priority?: { name?: string | null } | null;
    assignee?: JiraUserLike | null;
    duedate?: string | null;
    updated?: string | null;
    issuetype?: { name?: string | null } | null;
    project?: { key?: string | null; name?: string | null } | null;
    labels?: unknown;
    components?: Array<{ name?: string | null }> | null;
    issuelinks?: JiraIssueLinkLike[] | null;
  };
}

export interface JiraMapperOptions {
  /** Exact configured custom field ID for story points (e.g. "customfield_10016"). */
  storyPointsFieldId?: string;
  /** Exact configured field ID for Jira's explicit Flagged/Impediment field. */
  flaggedFieldId?: string;
  /** Optional sprint name resolved externally (e.g. from Agile board API). */
  sprintName?: string | null;
  /** Optional sprint field ID containing Jira sprint object(s). */
  sprintFieldId?: string;
}

/** Honest Jira user summary with NO fabricated capacity or focus scores. */
export interface JiraMemberSummary {
  id: string;
  name: string;
  initials: string;
  capacityHours: null;
  assignedHours: null;
  focusScore: null;
}

const REVIEW_STATUS_PATTERN =
  /\b(in\s*review|code\s*review|peer\s*review|ready\s*for\s*review|review)\b/i;

const BLOCK_LINK_INWARD_PATTERN = /\bblocked\s+by\b/i;

const DATE_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

function extractAdfNodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const adf = node as AdfNode;

  if (adf.type === 'hardBreak') return '\n';
  if (typeof adf.text === 'string') return adf.text;

  if (!Array.isArray(adf.content)) return '';

  const parts = adf.content.map(extractAdfNodeText).filter((part) => part.length > 0);
  const blockTypes = new Set([
    'doc',
    'paragraph',
    'heading',
    'bulletList',
    'orderedList',
    'listItem',
    'blockquote',
    'codeBlock',
  ]);

  if (adf.type && blockTypes.has(adf.type)) {
    return parts.join(adf.type === 'paragraph' || adf.type === 'heading' ? '' : '\n');
  }

  return parts.join('');
}

/**
 * Safely converts Jira description input (plain string, ADF JSON object, null,
 * or malformed data) into readable plain text. Never throws.
 */
export function extractPlainTextFromAdf(description: unknown): string {
  if (description == null) return '';
  if (typeof description === 'string') return description.trim();
  if (typeof description !== 'object') return '';

  const text = extractAdfNodeText(description);
  return text
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Maps a Jira status object into TaskPilot's status + normalized statusCategory.
 * - new -> 'todo'
 * - indeterminate -> 'review' ONLY if the actual status name indicates review,
 *   otherwise 'in-progress'
 * - done -> 'done'
 */
export function mapJiraStatus(status?: JiraStatusLike | null): {
  status: TaskStatus;
  statusCategory?: JiraStatusCategory;
  statusName?: string;
} {
  const statusName = typeof status?.name === 'string' && status.name.trim()
    ? status.name.trim()
    : undefined;
  const rawCategory = status?.statusCategory?.key?.toLowerCase().trim();

  if (rawCategory === 'done') {
    return { status: 'done', statusCategory: 'done', statusName };
  }

  if (rawCategory === 'new') {
    return { status: 'todo', statusCategory: 'new', statusName };
  }

  if (rawCategory === 'indeterminate') {
    const isReview = Boolean(statusName && REVIEW_STATUS_PATTERN.test(statusName));
    return {
      status: isReview ? 'review' : 'in-progress',
      statusCategory: 'indeterminate',
      statusName,
    };
  }

  // Fallback when statusCategory.key is missing: only map review with explicit name evidence.
  if (statusName && REVIEW_STATUS_PATTERN.test(statusName)) {
    return { status: 'review', statusName };
  }

  return { status: 'todo', statusName };
}

/**
 * Maps a Jira priority name into TaskPilot's priority scale.
 */
export function mapJiraPriority(priority?: { name?: string | null } | null): TaskPriority {
  const name = priority?.name?.toLowerCase().trim() ?? '';
  if (name === 'highest' || name === 'blocker' || name === 'critical' || name === 'urgent') {
    return 'urgent';
  }
  if (name === 'high') return 'high';
  if (name === 'low' || name === 'lowest' || name === 'trivial') return 'low';
  return 'medium';
}

function isFlaggedValueActive(raw: unknown): boolean {
  if (raw === true) return true;
  if (typeof raw === 'string') return raw.toLowerCase().includes('impediment');
  if (Array.isArray(raw)) return raw.some(isFlaggedValueActive);
  if (raw && typeof raw === 'object') {
    const value = (raw as { value?: unknown }).value;
    return typeof value === 'string' && value.toLowerCase().includes('impediment');
  }
  return false;
}

/**
 * Extracts explicit blocker evidence ONLY from Jira issue links ("is blocked by")
 * whose blocker is not done, or from an explicitly configured Flagged field.
 * Never infers blockers from issue summary or description text.
 */
export function extractExplicitBlockers(
  fields: JiraIssueLike['fields'] | undefined,
  flaggedFieldId?: string
): { isBlocked: boolean; blockerKeys: string[] } {
  const blockerKeys = new Set<string>();

  if (Array.isArray(fields?.issuelinks)) {
    for (const link of fields.issuelinks) {
      const inwardLabel = link?.type?.inward ?? '';
      const blockerKey = link?.inwardIssue?.key?.trim();
      if (!blockerKey || !BLOCK_LINK_INWARD_PATTERN.test(inwardLabel)) continue;

      const blockerCategory = link.inwardIssue?.fields?.status?.statusCategory?.key
        ?.toLowerCase()
        .trim();
      // Ignore completed blocking issues so resolved dependencies do not cause false alerts.
      if (blockerCategory === 'done') continue;

      blockerKeys.add(blockerKey);
    }
  }

  const flaggedActive =
    Boolean(flaggedFieldId) &&
    Boolean(fields) &&
    isFlaggedValueActive(fields?.[flaggedFieldId as string]);

  const keys = Array.from(blockerKeys);
  return {
    isBlocked: flaggedActive || keys.length > 0,
    blockerKeys: keys,
  };
}

function normalizeDateOnly(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = DATE_PREFIX_PATTERN.exec(trimmed);
  if (!match) return null;
  const parsed = new Date(`${match[1]}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== match[1]) {
    return null;
  }
  return match[1];
}

function extractStoryPoints(
  fields: JiraIssueLike['fields'] | undefined,
  storyPointsFieldId?: string
): number | null {
  if (!storyPointsFieldId || !fields) return null;
  const raw = fields[storyPointsFieldId];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  return null;
}

function extractSprintName(
  fields: JiraIssueLike['fields'] | undefined,
  options?: JiraMapperOptions
): string | null {
  if (options?.sprintName && options.sprintName.trim()) {
    return options.sprintName.trim();
  }
  if (!options?.sprintFieldId || !fields) return null;

  const raw = fields[options.sprintFieldId];
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const sprintObjs = raw.filter(
    (entry): entry is { name?: string | null; state?: string | null } =>
      Boolean(entry) && typeof entry === 'object'
  );
  const active = sprintObjs.find((s) => s.state?.toLowerCase() === 'active' && s.name?.trim());
  if (active?.name) return active.name.trim();

  const firstNamed = sprintObjs.find((s) => typeof s.name === 'string' && s.name.trim());
  return firstNamed?.name ? firstNamed.name.trim() : null;
}

/**
 * Converts a Jira issue-like payload into TaskPilot's normalized TaskItem.
 * Safely defaults missing text fields while preserving `null` for genuinely
 * unavailable fields (dueDate, storyPoints, assigneeId, sprint).
 */
export function mapJiraIssueToTask(
  issue: JiraIssueLike,
  options?: JiraMapperOptions
): TaskItem {
  const fields = issue.fields;
  const key = typeof issue.key === 'string' && issue.key.trim() ? issue.key.trim() : 'UNKNOWN';
  const id = typeof issue.id === 'string' && issue.id.trim() ? issue.id.trim() : key;
  const title =
    typeof fields?.summary === 'string' && fields.summary.trim()
      ? fields.summary.trim()
      : 'Untitled Jira Issue';

  const statusInfo = mapJiraStatus(fields?.status);
  const priority = mapJiraPriority(fields?.priority);
  const blockers = extractExplicitBlockers(fields, options?.flaggedFieldId);

  const components = Array.isArray(fields?.components)
    ? fields.components
        .map((c) => (typeof c?.name === 'string' ? c.name.trim() : ''))
        .filter((name) => name.length > 0)
    : undefined;

  const labels = Array.isArray(fields?.labels)
    ? fields.labels
        .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
        .map((l) => l.trim())
    : undefined;

  const issueType =
    typeof fields?.issuetype?.name === 'string' && fields.issuetype.name.trim()
      ? fields.issuetype.name.trim()
      : undefined;

  const category = components?.[0] ?? issueType ?? 'Uncategorized';

  const projectKey =
    typeof fields?.project?.key === 'string' && fields.project.key.trim()
      ? fields.project.key.trim()
      : undefined;

  const updatedAt =
    typeof fields?.updated === 'string' &&
    fields.updated.trim() &&
    !Number.isNaN(new Date(fields.updated).getTime())
      ? fields.updated.trim()
      : null;

  return {
    id,
    key,
    title,
    description: extractPlainTextFromAdf(fields?.description),
    status: statusInfo.status,
    statusName: statusInfo.statusName,
    statusCategory: statusInfo.statusCategory,
    priority,
    assigneeId:
      typeof fields?.assignee?.accountId === 'string' && fields.assignee.accountId.trim()
        ? fields.assignee.accountId.trim()
        : null,
    category,
    storyPoints: extractStoryPoints(fields, options?.storyPointsFieldId),
    dueDate: normalizeDateOnly(fields?.duedate),
    sprint: extractSprintName(fields, options),
    updatedAt,
    isBlocked: blockers.isBlocked,
    blockerKeys: blockers.blockerKeys,
    aiRiskFlag: blockers.isBlocked ? 'blocked' : 'none',
    issueType,
    labels,
    components,
    projectKey,
  };
}

/**
 * Maps a Jira user into an honest summary record without inventing capacity
 * hours, assigned hours, or focus scores (Jira APIs do not provide those).
 */
export function mapJiraUserToMemberSummary(user: JiraUserLike): JiraMemberSummary {
  const id = typeof user.accountId === 'string' && user.accountId.trim()
    ? user.accountId.trim()
    : 'unassigned';
  const name = typeof user.displayName === 'string' && user.displayName.trim()
    ? user.displayName.trim()
    : 'Unknown User';
  const parts = name.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : name.slice(0, 2).toUpperCase();

  return {
    id,
    name,
    initials,
    capacityHours: null,
    assignedHours: null,
    focusScore: null,
  };
}
