/**
 * TaskPilot AI — Local Rule-Based AI Task Summary Engine (taskSummaryEngine.ts)
 * ----------------------------------------------------------------------------
 * Generates concise, deterministic task summaries strictly from available
 * TaskItem and TeamMember fields.
 *
 * Guarantees:
 * - Zero external AI APIs, zero API keys, zero network requests.
 * - Never invents assignees, deadlines, descriptions, estimates, or blockers.
 * - Explicitly reports missing fields for transparency.
 * - Never mutates input task or team member records.
 * - Accepts an explicit `referenceDate` for deterministic due-date wording.
 */

import type {
  TaskItem,
  TaskPriority,
  TaskStatus,
  TaskSummaryMissingField,
  TaskSummaryResult,
  TeamMember,
} from '../types/index.ts';

export interface TaskSummaryOptions {
  /** Reference date (Date or ISO string) used for due-date relative phrasing. */
  referenceDate?: Date | string;
  /** Maximum characters kept from the task description excerpt (default: 160). */
  maxDescriptionLength?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TASK_KEY_IN_PROMPT_PATTERN = /\b([A-Za-z][A-Za-z0-9_]*-\d+)\b/;

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  'in-progress': 'In Progress',
  review: 'In Review',
  done: 'Done',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

const MISSING_FIELD_LABELS: Record<TaskSummaryMissingField, string> = {
  title: 'title',
  description: 'description',
  assignee: 'assignee',
  dueDate: 'due date',
};

function parseToUtcDayMs(value: Date | string | null | undefined): number | null {
  if (value == null) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const utcMs = Date.UTC(year, month - 1, day);
    const check = new Date(utcMs);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return utcMs;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

function formatUtcDay(utcDayMs: number): string {
  return new Date(utcDayMs).toISOString().slice(0, 10);
}

/**
 * Extracts a concise first-sentence excerpt capped at `maxLength` characters
 * on a clean word boundary. Returns null if the description is blank.
 */
function buildDescriptionExcerpt(rawDescription: string, maxLength: number): string | null {
  const normalized = rawDescription.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;

  const sentenceMatch = /^(.+?[.!?])(\s|$)/.exec(normalized);
  const candidate = sentenceMatch ? sentenceMatch[1].trim() : normalized;

  if (candidate.length <= maxLength) {
    return candidate;
  }

  const sliced = candidate.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace > maxLength * 0.5 ? sliced.slice(0, lastSpace) : sliced)
    .replace(/[,;:\-–—\s]+$/, '');
  return `${trimmed}...`;
}

function getUniqueBlockerKeys(task: TaskItem): string[] {
  if (!Array.isArray(task.blockerKeys)) return [];
  const unique = new Set<string>();
  for (const key of task.blockerKeys) {
    const trimmed = typeof key === 'string' ? key.trim() : '';
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique);
}

/**
 * Extracts the first Jira-style task key (e.g. "TP-108") from a user prompt.
 * Normalizes the returned key to uppercase. Returns null when none is found.
 */
export function findTaskKeyInPrompt(prompt: string): string | null {
  if (typeof prompt !== 'string' || !prompt.trim()) return null;
  const match = TASK_KEY_IN_PROMPT_PATTERN.exec(prompt);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Builds a deterministic, grounded summary for a single task using only the
 * data available on `task` and optional `teamMembers`.
 */
export function summarizeTask(
  task: TaskItem,
  teamMembers: readonly TeamMember[] = [],
  options: TaskSummaryOptions = {}
): TaskSummaryResult {
  const maxDescriptionLength = options.maxDescriptionLength ?? 160;
  const refDayMs = parseToUtcDayMs(options.referenceDate ?? new Date());

  const missingFields: TaskSummaryMissingField[] = [];
  const sourceFieldsUsed: string[] = [];

  // Title
  const rawTitle = typeof task.title === 'string' ? task.title.trim() : '';
  const hasTitle = rawTitle.length > 0;
  const displayTitle = hasTitle ? rawTitle : 'Untitled task';
  if (hasTitle) {
    sourceFieldsUsed.push('title');
  } else {
    missingFields.push('title');
  }

  // Description
  const descriptionExcerpt =
    typeof task.description === 'string'
      ? buildDescriptionExcerpt(task.description, maxDescriptionLength)
      : null;
  if (descriptionExcerpt) {
    sourceFieldsUsed.push('description');
  } else {
    missingFields.push('description');
  }

  // Status
  const rawStatusName =
    typeof task.statusName === 'string' && task.statusName.trim()
      ? task.statusName.trim()
      : null;
  const statusLabel = rawStatusName ?? STATUS_LABELS[task.status];
  sourceFieldsUsed.push('status');

  // Priority
  const priorityLabel = PRIORITY_LABELS[task.priority];
  sourceFieldsUsed.push('priority');

  // Assignee (resolve only from provided teamMembers — never invent a name)
  const rawAssigneeId =
    typeof task.assigneeId === 'string' && task.assigneeId.trim()
      ? task.assigneeId.trim()
      : null;
  let assigneeLabel = 'Unassigned';
  if (rawAssigneeId) {
    const matchedMember = teamMembers.find((member) => member.id === rawAssigneeId);
    assigneeLabel = matchedMember ? matchedMember.name : `Assigned (ID: ${rawAssigneeId})`;
    sourceFieldsUsed.push('assignee');
  } else {
    missingFields.push('assignee');
  }

  // Due date
  const dueDayMs = parseToUtcDayMs(task.dueDate);
  let dueDateLabel = 'No due date set';
  let dueSentencePart = 'with no due date set';
  if (dueDayMs !== null) {
    const formattedDue = formatUtcDay(dueDayMs);
    sourceFieldsUsed.push('dueDate');

    if (task.status === 'done') {
      dueDateLabel = `Completed (due ${formattedDue})`;
      dueSentencePart = `(due date was ${formattedDue})`;
    } else if (refDayMs !== null) {
      const diffDays = Math.round((dueDayMs - refDayMs) / MS_PER_DAY);
      if (diffDays < 0) {
        const overdueDays = Math.abs(diffDays);
        const dayWord = overdueDays === 1 ? 'day' : 'days';
        dueDateLabel = `${formattedDue} (${overdueDays} ${dayWord} overdue)`;
        dueSentencePart = `and is ${overdueDays} ${dayWord} overdue (due ${formattedDue})`;
      } else if (diffDays === 0) {
        dueDateLabel = `${formattedDue} (due today)`;
        dueSentencePart = `and is due today (${formattedDue})`;
      } else {
        const dayWord = diffDays === 1 ? 'day' : 'days';
        dueDateLabel = `${formattedDue} (due in ${diffDays} ${dayWord})`;
        dueSentencePart = `and is due in ${diffDays} ${dayWord} (${formattedDue})`;
      }
    } else {
      dueDateLabel = formattedDue;
      dueSentencePart = `with due date ${formattedDue}`;
    }
  } else {
    missingFields.push('dueDate');
  }

  // Explicit optional facts only (never guessed from free text)
  const blockerKeys = getUniqueBlockerKeys(task);
  const hasExplicitBlocker =
    task.isBlocked === true || task.aiRiskFlag === 'blocked' || blockerKeys.length > 0;
  if (hasExplicitBlocker) {
    sourceFieldsUsed.push('blocker');
  }

  const hasStoryPoints =
    typeof task.storyPoints === 'number' &&
    Number.isFinite(task.storyPoints) &&
    task.storyPoints >= 0;
  if (hasStoryPoints) {
    sourceFieldsUsed.push('storyPoints');
  }

  const headline = `${task.key}: ${displayTitle}`;

  const ownerPhrase = rawAssigneeId ? `assigned to ${assigneeLabel}` : 'currently unassigned';
  const sentence1 = `${task.key} ("${displayTitle}") is ${statusLabel} at ${priorityLabel} priority, ${ownerPhrase}, ${dueSentencePart}.`;
  const sentence2 = descriptionExcerpt
    ? descriptionExcerpt
    : '';
  const briefSummary = sentence2 ? `${sentence1} ${sentence2}` : sentence1;

  const bullets: string[] = [
    `Status: ${statusLabel}`,
    `Priority: ${priorityLabel}`,
    `Assignee: ${assigneeLabel}`,
    `Due date: ${dueDateLabel}`,
    `Description: ${descriptionExcerpt ?? 'No description provided.'}`,
  ];

  if (hasStoryPoints) {
    bullets.push(`Story points: ${task.storyPoints}`);
  }

  if (hasExplicitBlocker) {
    const blockerDetail =
      blockerKeys.length > 0
        ? `Explicitly marked as blocked (blocking issue(s): ${blockerKeys.join(', ')}).`
        : 'Explicitly marked as blocked.';
    bullets.push(`Blocker: ${blockerDetail}`);
  }

  return {
    taskKey: task.key,
    headline,
    briefSummary,
    bullets,
    missingFields,
    sourceFieldsUsed,
    mode: 'rule-based-local',
  };
}

/**
 * Formats a TaskSummaryResult into readable plain text for the AI Assistant UI.
 */
export function formatTaskSummaryText(summary: TaskSummaryResult): string {
  const lines = [
    '[Local Rule-Based Summary]',
    '',
    summary.headline,
    '',
    summary.briefSummary,
    '',
    ...summary.bullets.map((bullet) => `• ${bullet}`),
  ];

  if (summary.missingFields.length > 0) {
    const missingText = summary.missingFields
      .map((field) => MISSING_FIELD_LABELS[field])
      .join(', ');
    lines.push('', `Missing details: ${missingText}.`);
  }

  return lines.join('\n');
}
