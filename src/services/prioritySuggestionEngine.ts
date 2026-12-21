/**
 * TaskPilot AI — Smart Task Priority Suggestion Engine (prioritySuggestionEngine.ts)
 * ----------------------------------------------------------------------------
 * Deterministic, explainable, advisory-only priority suggestion engine.
 *
 * Guarantees:
 * - Zero external AI APIs, zero API keys, zero network requests.
 * - Never mutates input tasks or automatically changes actual `task.priority`.
 * - Never invents missing dates, blockers, assignees, or estimates.
 * - Never infers blockers from free-text titles or descriptions.
 * - Never automatically downgrades a human-set priority.
 * - Uses an explicit UTC-normalized `referenceDate` for deterministic tests.
 */

import type {
  PrioritySuggestionEvidence,
  PrioritySuggestionResult,
  TaskItem,
  TaskPriority,
  TaskSummaryMissingField,
} from '../types/index.ts';

export interface PrioritySuggestionOptions {
  /** Reference date (Date or ISO string) normalized to UTC calendar day. */
  referenceDate?: Date | string;
  /** Days ahead considered approaching deadline (default: 3). */
  approachingDeadlineDays?: number;
  /** Days without update before a task counts as stale (default: 7). */
  staleDaysThreshold?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const PRIORITY_TO_RANK: Record<TaskPriority, number> = {
  low: 0,
  medium: 1,
  high: 2,
  urgent: 3,
};

const RANK_TO_PRIORITY: Record<number, TaskPriority> = {
  0: 'low',
  1: 'medium',
  2: 'high',
  3: 'urgent',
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

function getUniqueBlockerKeys(task: TaskItem): string[] {
  if (!Array.isArray(task.blockerKeys)) return [];
  const unique = new Set<string>();
  for (const key of task.blockerKeys) {
    const trimmed = typeof key === 'string' ? key.trim() : '';
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique);
}

function collectMissingFields(task: TaskItem, validDueDate: boolean): TaskSummaryMissingField[] {
  const missing: TaskSummaryMissingField[] = [];
  if (typeof task.title !== 'string' || !task.title.trim()) missing.push('title');
  if (typeof task.description !== 'string' || !task.description.trim()) missing.push('description');
  if (typeof task.assigneeId !== 'string' || !task.assigneeId.trim()) missing.push('assignee');
  if (!validDueDate) missing.push('dueDate');
  return missing;
}

function scoreToPriorityFloorRank(score: number): number {
  if (score >= 4) return 3; // urgent
  if (score >= 2) return 2; // high
  if (score === 1) return 1; // medium
  return 0; // low
}

/**
 * Produces an advisory, rule-based priority suggestion for a single task.
 * Never modifies `task.priority` or any other field on the input task.
 */
export function suggestTaskPriority(
  task: TaskItem,
  options: PrioritySuggestionOptions = {}
): PrioritySuggestionResult {
  const refDayMs = parseToUtcDayMs(options.referenceDate ?? new Date());
  const approachingDays = options.approachingDeadlineDays ?? 3;
  const staleDays = options.staleDaysThreshold ?? 7;

  const dueDayMs = parseToUtcDayMs(task.dueDate);
  const missingFields = collectMissingFields(task, dueDayMs !== null);

  // Completed tasks never receive priority escalation.
  if (task.status === 'done') {
    const detail = 'Task is already completed; no priority change is needed.';
    return {
      taskKey: task.key,
      currentPriority: task.priority,
      suggestedPriority: task.priority,
      changeDirection: 'keep',
      urgencyScore: 0,
      reasons: [detail],
      evidence: [{ factor: 'completed', points: 0, detail }],
      missingFields,
      mode: 'rule-based-local',
    };
  }

  const evidence: PrioritySuggestionEvidence[] = [];
  let urgencyScore = 0;

  // 1. Due date urgency (mutually exclusive tiers)
  if (dueDayMs !== null && refDayMs !== null) {
    const diffDays = Math.round((dueDayMs - refDayMs) / MS_PER_DAY);
    const dueLabel = formatUtcDay(dueDayMs);

    if (diffDays < 0) {
      const overdueDays = Math.abs(diffDays);
      const dayWord = overdueDays === 1 ? 'day' : 'days';
      urgencyScore += 3;
      evidence.push({
        factor: 'overdue',
        points: 3,
        detail: `Due date ${dueLabel} is ${overdueDays} ${dayWord} overdue.`,
      });
    } else if (diffDays <= 1) {
      const timing = diffDays === 0 ? 'due today' : 'due tomorrow';
      urgencyScore += 2;
      evidence.push({
        factor: 'due-soon',
        points: 2,
        detail: `Task is ${timing} (${dueLabel}).`,
      });
    } else if (diffDays <= approachingDays) {
      urgencyScore += 1;
      evidence.push({
        factor: 'deadline-approaching',
        points: 1,
        detail: `Deadline is approaching in ${diffDays} days (${dueLabel}).`,
      });
    }

    // Additional signal for unstarted ('todo') tasks close to deadline (0..2 days)
    if (task.status === 'todo' && diffDays >= 0 && diffDays <= 2) {
      const timing =
        diffDays === 0 ? 'today' : diffDays === 1 ? 'tomorrow' : `in ${diffDays} days`;
      urgencyScore += 1;
      evidence.push({
        factor: 'not-started-near-due',
        points: 1,
        detail: `Task is still To Do and due ${timing} (${dueLabel}).`,
      });
    }
  }

  // 2. Explicit blocker evidence only (never inferred from prose)
  const blockerKeys = getUniqueBlockerKeys(task);
  const hasExplicitBlocker =
    task.isBlocked === true || blockerKeys.length > 0 || task.aiRiskFlag === 'blocked';
  if (hasExplicitBlocker) {
    urgencyScore += 2;
    evidence.push({
      factor: 'explicit-blocker',
      points: 2,
      detail:
        blockerKeys.length > 0
          ? `Explicitly blocked by: ${blockerKeys.join(', ')}.`
          : 'Explicitly marked as blocked.',
    });
  } else if (task.aiRiskFlag === 'at-risk') {
    urgencyScore += 1;
    evidence.push({
      factor: 'at-risk-flag',
      points: 1,
      detail: 'Explicitly flagged as at-risk.',
    });
  }

  // 3. Stale task (only when valid updatedAt exists)
  const updatedDayMs = parseToUtcDayMs(task.updatedAt);
  if (updatedDayMs !== null && refDayMs !== null) {
    const daysSinceUpdate = Math.round((refDayMs - updatedDayMs) / MS_PER_DAY);
    if (daysSinceUpdate >= staleDays) {
      const updatedLabel = formatUtcDay(updatedDayMs);
      urgencyScore += 1;
      evidence.push({
        factor: 'stale',
        points: 1,
        detail: `No updates for ${daysSinceUpdate} days (last updated ${updatedLabel}).`,
      });
    }
  }

  // 4. Unassigned high-effort task (only when valid storyPoints >= 5)
  const isUnassigned = typeof task.assigneeId !== 'string' || !task.assigneeId.trim();
  const hasHighEffort =
    typeof task.storyPoints === 'number' &&
    Number.isFinite(task.storyPoints) &&
    task.storyPoints >= 5;
  if (isUnassigned && hasHighEffort) {
    urgencyScore += 1;
    evidence.push({
      factor: 'unassigned-high-effort',
      points: 1,
      detail: `Task is unassigned with ${task.storyPoints} story points.`,
    });
  }

  if (evidence.length === 0) {
    evidence.push({
      factor: 'no-escalation-signals',
      points: 0,
      detail: 'No escalation signals detected from the available task fields.',
    });
  }

  const currentRank = PRIORITY_TO_RANK[task.priority];
  const floorRank = scoreToPriorityFloorRank(urgencyScore);
  // Conservative: never automatically downgrade human-set priority.
  const suggestedRank = Math.max(currentRank, floorRank);
  const suggestedPriority = RANK_TO_PRIORITY[suggestedRank];
  const changeDirection = suggestedRank > currentRank ? 'raise' : 'keep';

  return {
    taskKey: task.key,
    currentPriority: task.priority,
    suggestedPriority,
    changeDirection,
    urgencyScore,
    reasons: evidence.map((item) => item.detail),
    evidence,
    missingFields,
    mode: 'rule-based-local',
  };
}

/**
 * Evaluates priority suggestions for a list of tasks.
 * Sorted with 'raise' recommendations first, then highest urgencyScore, then taskKey.
 */
export function suggestTaskPriorities(
  tasks: readonly TaskItem[],
  options: PrioritySuggestionOptions = {}
): PrioritySuggestionResult[] {
  const results = tasks.map((task) => suggestTaskPriority(task, options));
  return results.sort((a, b) => {
    if (a.changeDirection !== b.changeDirection) {
      return a.changeDirection === 'raise' ? -1 : 1;
    }
    if (b.urgencyScore !== a.urgencyScore) {
      return b.urgencyScore - a.urgencyScore;
    }
    return a.taskKey.localeCompare(b.taskKey);
  });
}

/**
 * Formats a single-task priority suggestion for the AI Assistant chat UI.
 */
export function formatPrioritySuggestionText(result: PrioritySuggestionResult): string {
  const actionLine =
    result.changeDirection === 'raise'
      ? `Suggested: Raise from ${PRIORITY_LABELS[result.currentPriority]} → ${PRIORITY_LABELS[result.suggestedPriority]} (urgency score: ${result.urgencyScore})`
      : `Suggested: Keep ${PRIORITY_LABELS[result.currentPriority]} (urgency score: ${result.urgencyScore})`;

  const lines = [
    '[Local Rule-Based Priority Suggestion · Advisory Only]',
    '',
    `${result.taskKey} — ${actionLine}`,
    '',
    ...result.evidence.map((item) =>
      item.points > 0 ? `• (+${item.points}) ${item.detail}` : `• ${item.detail}`
    ),
  ];

  if (result.missingFields.length > 0) {
    const missingText = result.missingFields
      .map((field) => MISSING_FIELD_LABELS[field])
      .join(', ');
    lines.push('', `Missing details: ${missingText}.`);
  }

  lines.push('', 'Note: Actual task priority is not modified automatically.');
  return lines.join('\n');
}

/**
 * Formats batch priority suggestions for the AI Assistant chat UI.
 */
export function formatPrioritySuggestionsBatchText(
  results: readonly PrioritySuggestionResult[]
): string {
  if (results.length === 0) {
    return (
      '[Local Rule-Based Priority Suggestions · Advisory Only]\n\n' +
      'No tasks are currently loaded in the workspace.'
    );
  }

  const raises = results.filter((r) => r.changeDirection === 'raise');
  const keeps = results.filter((r) => r.changeDirection === 'keep');

  const lines: string[] = [
    '[Local Rule-Based Priority Suggestions · Advisory Only]',
    '',
  ];

  if (raises.length > 0) {
    lines.push(`Consider raising priority (${raises.length}):`);
    for (const item of raises) {
      lines.push(
        `• ${item.taskKey}: ${PRIORITY_LABELS[item.currentPriority]} → ${PRIORITY_LABELS[item.suggestedPriority]} (score ${item.urgencyScore}) — ${item.reasons[0]}`
      );
    }
    lines.push('');
  } else {
    lines.push('No priority raises recommended based on available task signals.');
    lines.push('');
  }

  lines.push(
    `Keep current priority (${keeps.length}): ${keeps
      .map((r) => `${r.taskKey} (${PRIORITY_LABELS[r.currentPriority]})`)
      .join(', ')}.`
  );
  lines.push('', 'Note: Suggestions are advisory only; actual task priorities remain unchanged.');

  return lines.join('\n');
}
