/**
 * TaskPilot AI — AI Daily Standup & Progress Report Generator (standupReportEngine.ts)
 * ----------------------------------------------------------------------------
 * Pure, deterministic, local rule-based report builder reusing:
 * - src/services/sprintInsightsEngine.ts  (progress, workload, delays, coverage)
 * - src/services/prioritySuggestionEngine.ts (advisory 'raise' suggestions)
 * - src/services/taskSummaryEngine.ts     (consistent grounded title/assignee handling)
 *
 * Guarantees:
 * - Zero external AI APIs, API keys, paid services, or network calls.
 * - Never claims a live Jira connection without verified connected metadata.
 * - Uses only explicit blocker metadata & existing TaskItem.aiNote.
 * - Never mixes historical DEMO_VELOCITY into current task progress.
 * - Never mutates tasks, priorities, or statuses.
 * - Applies consistent transparent "(+X more)" truncation across all sections.
 */

import { suggestTaskPriorities } from './prioritySuggestionEngine.ts';
import { generateSprintInsights } from './sprintInsightsEngine.ts';
import { summarizeTask } from './taskSummaryEngine.ts';
import type {
  DailyStandupReport,
  DataSourceMode,
  IntegrationStatus,
  StandupDeadlineEntry,
  StandupTaskEntry,
  TaskItem,
  TaskPriority,
  TeamMember,
} from '../types/index.ts';

export interface StandupReportOptions {
  /** Explicit reference date (Date or ISO string) normalized to UTC calendar day. */
  referenceDate?: Date | string;
  /** Days ahead considered approaching deadline (default: 3). */
  approachingDeadlineDays?: number;
  /** Verified integration status metadata (never emits connected Jira label without it). */
  integrationStatus?: IntegrationStatus;
}

export interface FormatStandupReportOptions {
  /** Maximum bullets printed per section before showing "(+X more)" (default: 10). */
  maxItemsPerSection?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_MAX_ITEMS = 10;

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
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

/**
 * Resolves an honest data-source label.
 * NEVER emits a connected Jira label unless mode === 'jira', connected === true,
 * AND a non-empty projectKey are all verified.
 */
function resolveDataSourceInfo(
  integrationStatus?: IntegrationStatus
): { dataSourceMode: DataSourceMode; dataSourceLabel: string } {
  if (integrationStatus?.mode === 'jira') {
    const projectKey =
      typeof integrationStatus.projectKey === 'string'
        ? integrationStatus.projectKey.trim()
        : '';

    if (integrationStatus.connected === true && projectKey.length > 0) {
      return {
        dataSourceMode: 'jira',
        dataSourceLabel: `Jira Cloud (Read-Only) · ${projectKey}`,
      };
    }

    return {
      dataSourceMode: 'jira',
      dataSourceLabel: 'Jira Mode – Not Connected (No Live Data)',
    };
  }

  return {
    dataSourceMode: 'demo',
    dataSourceLabel: 'Demo Mode – Sample Data (Not Connected to Jira)',
  };
}

function extractAssigneeLabelFromSummary(bullets: readonly string[]): string {
  const line = bullets.find((b) => b.startsWith('Assignee: '));
  return line ? line.slice('Assignee: '.length) : 'Unassigned';
}

function buildTaskEntry(
  task: TaskItem,
  teamMembers: readonly TeamMember[],
  referenceDate: Date | string
): StandupTaskEntry {
  const summary = summarizeTask(task, teamMembers, { referenceDate });
  const titlePrefix = `${task.key}: `;
  const title = summary.headline.startsWith(titlePrefix)
    ? summary.headline.slice(titlePrefix.length)
    : summary.headline;

  const dueDayMs = parseToUtcDayMs(task.dueDate);
  const dueDate = dueDayMs !== null ? formatUtcDay(dueDayMs) : null;

  const storyPoints =
    typeof task.storyPoints === 'number' &&
    Number.isFinite(task.storyPoints) &&
    task.storyPoints >= 0
      ? task.storyPoints
      : null;

  // Reuse existing TaskItem.aiNote only (never invent notes or add new fields)
  const explicitNote =
    typeof task.aiNote === 'string' && task.aiNote.trim() ? task.aiNote.trim() : null;

  return {
    key: task.key,
    title,
    status: task.status,
    priority: task.priority,
    assigneeLabel: extractAssigneeLabelFromSummary(summary.bullets),
    dueDate,
    storyPoints,
    blockerKeys: getUniqueBlockerKeys(task),
    explicitNote,
  };
}

/**
 * Shared consistent truncation formatter for every applicable report section.
 */
function formatBoundedSection<T>(
  items: readonly T[],
  formatItem: (item: T) => string,
  emptyMessage: string,
  maxItems: number
): string[] {
  if (items.length === 0) {
    return [`• ${emptyMessage}`];
  }

  const visible = items.slice(0, maxItems).map((item) => `• ${formatItem(item)}`);
  const omittedCount = items.length - visible.length;
  if (omittedCount > 0) {
    visible.push(`• (+${omittedCount} more)`);
  }
  return visible;
}

function normalizeMaxItems(raw: number | undefined): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
    return raw;
  }
  return DEFAULT_MAX_ITEMS;
}

/**
 * Generates a deterministic, advisory-only Daily Standup & Progress Report.
 * Reuses sprintInsightsEngine, prioritySuggestionEngine, and taskSummaryEngine.
 */
export function generateDailyStandupReport(
  tasks: readonly TaskItem[],
  teamMembers: readonly TeamMember[],
  options: StandupReportOptions = {}
): DailyStandupReport {
  const referenceDate = options.referenceDate ?? new Date();
  const refDayMs = parseToUtcDayMs(referenceDate);
  const reportDate = refDayMs !== null ? formatUtcDay(refDayMs) : formatUtcDay(Date.now());
  const approachingDeadlineDays = options.approachingDeadlineDays ?? 3;

  const { dataSourceMode, dataSourceLabel } = resolveDataSourceInfo(options.integrationStatus);

  // Reuse Sprint Insights engine for progress, workload, delays, and coverage
  const insights = generateSprintInsights(tasks, teamMembers, {
    referenceDate,
    approachingDeadlineDays,
  });

  // Reuse Priority Suggestion engine for advisory raise watch list (unfinished only)
  const unfinishedTasks = tasks.filter((t) => t.status !== 'done');
  const priorityRaises = suggestTaskPriorities(unfinishedTasks, {
    referenceDate,
    approachingDeadlineDays,
  }).filter((result) => result.changeDirection === 'raise');

  // Build consistent task entries via taskSummaryEngine
  const entryByKey = new Map<string, StandupTaskEntry>();
  const completedTasks: StandupTaskEntry[] = [];
  const inProgressTasks: StandupTaskEntry[] = [];
  const inReviewTasks: StandupTaskEntry[] = [];

  let blankTitleCount = 0;
  let blankDescriptionCount = 0;

  for (const task of tasks) {
    if (typeof task.title !== 'string' || !task.title.trim()) blankTitleCount += 1;
    if (typeof task.description !== 'string' || !task.description.trim()) {
      blankDescriptionCount += 1;
    }

    const entry = buildTaskEntry(task, teamMembers, referenceDate);
    entryByKey.set(task.key, entry);

    if (task.status === 'done') completedTasks.push(entry);
    else if (task.status === 'in-progress') inProgressTasks.push(entry);
    else if (task.status === 'review') inReviewTasks.push(entry);
  }

  const pickEntries = (keys: readonly string[]): StandupTaskEntry[] => {
    const result: StandupTaskEntry[] = [];
    for (const key of keys) {
      const entry = entryByKey.get(key);
      if (entry) result.push(entry);
    }
    return result;
  };

  const blockedTasks = pickEntries(insights.delays.explicitlyBlockedTaskKeys);
  const atRiskTasks = pickEntries(insights.delays.atRiskTaskKeys);

  // Upcoming & overdue deadlines (strictly from valid due dates on unfinished tasks)
  const upcomingDeadlines: StandupDeadlineEntry[] = [];
  if (refDayMs !== null) {
    for (const task of unfinishedTasks) {
      const dueDayMs = parseToUtcDayMs(task.dueDate);
      if (dueDayMs === null) continue;
      const dayOffset = Math.round((dueDayMs - refDayMs) / MS_PER_DAY);
      if (dayOffset > approachingDeadlineDays) continue;

      const entry = entryByKey.get(task.key);
      if (!entry || !entry.dueDate) continue;

      const bucket: StandupDeadlineEntry['bucket'] =
        dayOffset < 0 ? 'overdue' : dayOffset <= 1 ? 'due-soon' : 'approaching';

      upcomingDeadlines.push({
        key: entry.key,
        title: entry.title,
        assigneeLabel: entry.assigneeLabel,
        dueDate: entry.dueDate,
        bucket,
        dayOffset,
      });
    }

    upcomingDeadlines.sort((a, b) => {
      if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
      return a.key.localeCompare(b.key);
    });
  }

  // Honest team summary strings
  const overloadedMembers = insights.workload.overloadedMemberIds
    .map((id) => insights.workload.members.find((m) => m.memberId === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => `${m.name} (${m.assignedHours}h/${m.capacityHours}h, ${m.utilizationPercent}%)`);

  const availableHelpers = insights.workload.availableHelperIds
    .map((id) => insights.workload.members.find((m) => m.memberId === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => `${m.name} (${m.availableHours}h open)`);

  // Honest missing-data notes
  const missingDataNotes: string[] = [];
  const cov = insights.dataCoverage;

  if (cov.tasksTotal > 0 && cov.tasksWithDueDate < cov.tasksTotal) {
    missingDataNotes.push(
      `Missing or invalid due dates on ${cov.tasksTotal - cov.tasksWithDueDate}/${cov.tasksTotal} task(s).`
    );
  }
  if (cov.tasksTotal > 0 && cov.tasksWithStoryPoints < cov.tasksTotal) {
    missingDataNotes.push(
      `Unestimated story points on ${cov.tasksTotal - cov.tasksWithStoryPoints}/${cov.tasksTotal} task(s).`
    );
  }
  if (cov.tasksTotal > 0 && cov.tasksWithUpdatedAt < cov.tasksTotal) {
    missingDataNotes.push(
      `Missing updatedAt timestamps on ${cov.tasksTotal - cov.tasksWithUpdatedAt}/${cov.tasksTotal} task(s) (stale-task detection partial/skipped).`
    );
  }
  if (insights.delays.unassignedTaskKeys.length > 0) {
    missingDataNotes.push(
      `Unassigned unfinished task(s): ${insights.delays.unassignedTaskKeys.join(', ')}.`
    );
  }
  if (cov.membersTotal > 0 && cov.membersWithCapacity < cov.membersTotal) {
    missingDataNotes.push(
      `Missing or invalid capacity hours for ${cov.membersTotal - cov.membersWithCapacity}/${cov.membersTotal} team member(s).`
    );
  }
  if (blankTitleCount > 0) {
    missingDataNotes.push(`Missing title on ${blankTitleCount} task(s) (shown as "Untitled task").`);
  }
  if (blankDescriptionCount > 0) {
    missingDataNotes.push(`Missing description on ${blankDescriptionCount} task(s).`);
  }

  return {
    reportDate,
    dataSourceMode,
    dataSourceLabel,
    completedTasks,
    inProgressTasks,
    inReviewTasks,
    todoCount: insights.progress.todoCount,
    blockedTasks,
    atRiskTasks,
    upcomingDeadlines,
    priorityRaises,
    teamSummary: {
      progress: insights.progress,
      totalCapacityHours: insights.workload.totalCapacityHours,
      totalAssignedHours: insights.workload.totalAssignedHours,
      teamUtilizationPercent: insights.workload.teamUtilizationPercent,
      overloadedMembers,
      availableHelpers,
    },
    missingDataNotes,
    dataCoverage: cov,
    mode: 'rule-based-local',
  };
}

/**
 * Formats a DailyStandupReport into crisp, transparent plain text for the AI Assistant UI.
 * Applies `maxItemsPerSection` consistently across every applicable section.
 */
export function formatDailyStandupReportText(
  report: DailyStandupReport,
  options: FormatStandupReportOptions = {}
): string {
  const maxItems = normalizeMaxItems(options.maxItemsPerSection);
  const { progress } = report.teamSummary;

  const taskPctText =
    progress.taskCompletionPercent !== null ? `${progress.taskCompletionPercent}%` : 'N/A';
  const pointPctText =
    progress.storyPointCompletionPercent !== null
      ? `${progress.storyPointCompletionPercent}%`
      : 'N/A';

  const formatEntry = (t: StandupTaskEntry) => {
    const pts = t.storyPoints !== null ? `, ${t.storyPoints} pts` : '';
    const due = t.dueDate ? `, due ${t.dueDate}` : ', no due date set';
    return `${t.key}: ${t.title} (${t.assigneeLabel}${pts}${due})`;
  };

  const formatBlocker = (t: StandupTaskEntry) => {
    const linkInfo = t.blockerKeys.length > 0 ? ` [blocked by: ${t.blockerKeys.join(', ')}]` : '';
    const noteInfo = t.explicitNote ? ` — Note: ${t.explicitNote}` : '';
    return `${t.key}: ${t.title} (${t.assigneeLabel})${linkInfo}${noteInfo}`;
  };

  const formatAtRisk = (t: StandupTaskEntry) => {
    const noteInfo = t.explicitNote ? ` — Note: ${t.explicitNote}` : '';
    return `${t.key}: ${t.title} (${t.assigneeLabel})${noteInfo}`;
  };

  const formatDeadline = (d: StandupDeadlineEntry) => {
    const timing =
      d.dayOffset < 0
        ? `${Math.abs(d.dayOffset)} day${Math.abs(d.dayOffset) === 1 ? '' : 's'} overdue`
        : d.dayOffset === 0
        ? 'due today'
        : d.dayOffset === 1
        ? 'due tomorrow'
        : `due in ${d.dayOffset} days`;
    return `${d.key}: ${d.title} (${d.assigneeLabel}, ${d.dueDate} — ${timing})`;
  };

  const lines: string[] = [
    '[Local Rule-Based Daily Standup & Progress Report · Advisory Only]',
    `Report Date: ${report.reportDate}`,
    `Data Source: ${report.dataSourceLabel}`,
    '',
    `Completed Tasks (${report.completedTasks.length}):`,
    ...formatBoundedSection(
      report.completedTasks,
      (t) => `${t.key}: ${t.title} (${t.assigneeLabel}${t.storyPoints !== null ? `, ${t.storyPoints} pts` : ''})`,
      'None completed yet.',
      maxItems
    ),
    '',
    `In Progress Tasks (${report.inProgressTasks.length}):`,
    ...formatBoundedSection(
      report.inProgressTasks,
      formatEntry,
      'None currently in progress.',
      maxItems
    ),
    '',
    `In Review Tasks (${report.inReviewTasks.length}):`,
    ...formatBoundedSection(
      report.inReviewTasks,
      formatEntry,
      'None currently in review.',
      maxItems
    ),
    `To Do backlog count: ${report.todoCount}`,
    '',
    `Blocked Tasks (${report.blockedTasks.length}):`,
    ...formatBoundedSection(
      report.blockedTasks,
      formatBlocker,
      'No explicitly blocked tasks reported.',
      maxItems
    ),
    '',
    `At-Risk Tasks (${report.atRiskTasks.length}):`,
    ...formatBoundedSection(
      report.atRiskTasks,
      formatAtRisk,
      'No explicitly at-risk tasks reported.',
      maxItems
    ),
    '',
    `Upcoming Deadlines (${report.upcomingDeadlines.length}):`,
    ...formatBoundedSection(
      report.upcomingDeadlines,
      formatDeadline,
      'No overdue or upcoming deadlines within the selected window.',
      maxItems
    ),
    '',
    'Team Progress Summary (current tasks only — separate from velocity history):',
    `• Task completion: ${progress.doneCount}/${progress.totalTasks} Done (${taskPctText})`,
    `• Story points: ${progress.completedEstimatedPoints}/${progress.totalEstimatedPoints} pts Done (${pointPctText}) · ${progress.inReviewEstimatedPoints} pts In Review`,
    report.teamSummary.teamUtilizationPercent !== null
      ? `• Team utilization: ${report.teamSummary.totalAssignedHours}h / ${report.teamSummary.totalCapacityHours}h (${report.teamSummary.teamUtilizationPercent}%)`
      : '• Team utilization: Unavailable (no valid capacity hours).',
    report.teamSummary.overloadedMembers.length > 0
      ? `• Overloaded: ${report.teamSummary.overloadedMembers.join(', ')}`
      : '• Overloaded: None detected from valid hour pairs.',
    report.teamSummary.availableHelpers.length > 0
      ? `• Available bandwidth (≥6h open): ${report.teamSummary.availableHelpers.join(', ')}`
      : '• Available bandwidth (≥6h open): None identified.',
  ];

  if (report.priorityRaises.length > 0) {
    lines.push(
      '',
      `Advisory Priority Raise Suggestions (${report.priorityRaises.length}):`,
      ...formatBoundedSection(
        report.priorityRaises,
        (r) =>
          `${r.taskKey}: ${PRIORITY_LABELS[r.currentPriority]} → ${PRIORITY_LABELS[r.suggestedPriority]} (score ${r.urgencyScore})`,
        'No priority raises suggested.',
        maxItems
      )
    );
  }

  if (report.missingDataNotes.length > 0) {
    lines.push(
      '',
      `Missing Data Notes (${report.missingDataNotes.length}):`,
      ...formatBoundedSection(
        report.missingDataNotes,
        (note) => note,
        'No missing data noted.',
        maxItems
      )
    );
  }

  lines.push(
    '',
    'Note: Advisory only. No tasks were modified, assigned, or synced to Jira.'
  );

  return lines.join('\n');
}
