/**
 * TaskPilot AI — AI Sprint Insights & Team Workload Engine (sprintInsightsEngine.ts)
 * ----------------------------------------------------------------------------
 * Pure, deterministic, local rule-based insights and advisory recommendations.
 *
 * Guarantees:
 * - Zero external AI APIs, zero API keys, zero network requests.
 * - Never mixes historical velocity series into task-derived completion metrics.
 * - Strictly validates hour pairs (capacityHours > 0, assignedHours >= 0, finite).
 * - Calculates aggregate team utilization as sum(valid assigned) / sum(valid capacity).
 * - Applies capacity status thresholds to the UNROUNDED utilization ratio.
 * - Normalizes missing, null, or blank task categories to 'Uncategorized'.
 * - Never invents capacity, effort, dates, blockers, or sprint data.
 * - Never mutates inputs, assigns tasks, changes priorities, or changes statuses.
 * - Uses an explicit UTC-normalized `referenceDate` for deterministic tests.
 */

import { hasValidHourPair } from '../utils/workload.ts';
import type {
  CategoryCompletionMetric,
  DelayPatternMetrics,
  MemberCapacityStatus,
  MemberWorkloadInsight,
  SprintDataCoverage,
  SprintInsightsReport,
  SprintProgressMetrics,
  SprintRecommendation,
  TaskItem,
  TeamMember,
} from '../types/index.ts';

export interface SprintInsightsOptions {
  /** Reference date (Date or ISO string) normalized to UTC calendar day. */
  referenceDate?: Date | string;
  /** Days ahead considered approaching deadline (default: 3). */
  approachingDeadlineDays?: number;
  /** Days without update before a task counts as stale (default: 7). */
  staleDaysThreshold?: number;
  /** Open hours required for a member to be listed as an available helper (default: 6). */
  helperAvailableHoursThreshold?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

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

function getUniqueBlockerKeys(task: TaskItem): string[] {
  if (!Array.isArray(task.blockerKeys)) return [];
  const unique = new Set<string>();
  for (const key of task.blockerKeys) {
    const trimmed = typeof key === 'string' ? key.trim() : '';
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique);
}

function isValidStoryPoints(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Classifies capacity strictly on the UNROUNDED ratio (assigned / capacity).
 * Example: 84.6 / 100 = 0.846 -> 'balanced' (even though rounded display is 85%).
 */
function classifyCapacityRatio(ratio: number): MemberCapacityStatus {
  if (ratio > 1) return 'overloaded';
  if (ratio >= 0.85) return 'high-load';
  if (ratio >= 0.6) return 'balanced';
  return 'underutilized';
}

function normalizeCategory(raw: unknown): string {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'Uncategorized';
}

/**
 * Generates deterministic, explainable sprint insights and workload
 * recommendations strictly from the supplied `tasks` and `teamMembers`.
 */
export function generateSprintInsights(
  tasks: readonly TaskItem[],
  teamMembers: readonly TeamMember[],
  options: SprintInsightsOptions = {}
): SprintInsightsReport {
  const refDayMs = parseToUtcDayMs(options.referenceDate ?? new Date());
  const approachingDays = options.approachingDeadlineDays ?? 3;
  const staleDays = options.staleDaysThreshold ?? 7;
  const helperThreshold = options.helperAvailableHoursThreshold ?? 6;

  // --- 1. Progress, Delay Patterns, Category Completion & Task Coverage ---
  const totalTasks = tasks.length;
  let doneCount = 0;
  let inReviewCount = 0;
  let inProgressCount = 0;
  let todoCount = 0;

  let estimatedTaskCount = 0;
  let unestimatedTaskCount = 0;
  let totalEstimatedPoints = 0;
  let completedEstimatedPoints = 0;
  let inReviewEstimatedPoints = 0;

  let tasksWithDueDate = 0;
  let tasksWithUpdatedAt = 0;
  let tasksWithAssignee = 0;

  const delays: DelayPatternMetrics = {
    overdueTaskKeys: [],
    dueSoonTaskKeys: [],
    approachingTaskKeys: [],
    staleTaskKeys: [],
    explicitlyBlockedTaskKeys: [],
    atRiskTaskKeys: [],
    inReviewTaskKeys: [],
    unassignedTaskKeys: [],
  };

  const categoryMap = new Map<string, { total: number; done: number }>();

  for (const task of tasks) {
    // Status counts
    if (task.status === 'done') doneCount += 1;
    else if (task.status === 'review') {
      inReviewCount += 1;
      delays.inReviewTaskKeys.push(task.key);
    } else if (task.status === 'in-progress') inProgressCount += 1;
    else todoCount += 1;

    // Category normalization (never produces undefined/empty keys)
    const category = normalizeCategory(task.category);
    const catEntry = categoryMap.get(category) ?? { total: 0, done: 0 };
    catEntry.total += 1;
    if (task.status === 'done') catEntry.done += 1;
    categoryMap.set(category, catEntry);

    // Story points (strictly separate from task counts and historical velocity)
    if (isValidStoryPoints(task.storyPoints)) {
      estimatedTaskCount += 1;
      totalEstimatedPoints += task.storyPoints;
      if (task.status === 'done') completedEstimatedPoints += task.storyPoints;
      if (task.status === 'review') inReviewEstimatedPoints += task.storyPoints;
    } else {
      unestimatedTaskCount += 1;
    }

    // Coverage checks
    const dueDayMs = parseToUtcDayMs(task.dueDate);
    if (dueDayMs !== null) tasksWithDueDate += 1;

    const updatedDayMs = parseToUtcDayMs(task.updatedAt);
    if (updatedDayMs !== null) tasksWithUpdatedAt += 1;

    const hasAssignee = typeof task.assigneeId === 'string' && task.assigneeId.trim().length > 0;
    if (hasAssignee) tasksWithAssignee += 1;

    // Delay & blocker patterns apply strictly to unfinished tasks
    if (task.status === 'done') continue;

    if (!hasAssignee) {
      delays.unassignedTaskKeys.push(task.key);
    }

    if (dueDayMs !== null && refDayMs !== null) {
      const diffDays = Math.round((dueDayMs - refDayMs) / MS_PER_DAY);
      if (diffDays < 0) {
        delays.overdueTaskKeys.push(task.key);
      } else if (diffDays <= 1) {
        delays.dueSoonTaskKeys.push(task.key);
      } else if (diffDays <= approachingDays) {
        delays.approachingTaskKeys.push(task.key);
      }
    }

    if (updatedDayMs !== null && refDayMs !== null) {
      const daysSinceUpdate = Math.round((refDayMs - updatedDayMs) / MS_PER_DAY);
      if (daysSinceUpdate >= staleDays) {
        delays.staleTaskKeys.push(task.key);
      }
    }

    // Explicit blocker evidence only (never inferred from prose)
    const blockerKeys = getUniqueBlockerKeys(task);
    const isExplicitlyBlocked =
      task.isBlocked === true || blockerKeys.length > 0 || task.aiRiskFlag === 'blocked';
    if (isExplicitlyBlocked) {
      delays.explicitlyBlockedTaskKeys.push(task.key);
    } else if (task.aiRiskFlag === 'at-risk') {
      delays.atRiskTaskKeys.push(task.key);
    }
  }

  const unfinishedCount = totalTasks - doneCount;
  const progress: SprintProgressMetrics = {
    totalTasks,
    doneCount,
    inReviewCount,
    inProgressCount,
    todoCount,
    unfinishedCount,
    taskCompletionPercent: totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : null,
    estimatedTaskCount,
    unestimatedTaskCount,
    totalEstimatedPoints,
    completedEstimatedPoints,
    inReviewEstimatedPoints,
    storyPointCompletionPercent:
      totalEstimatedPoints > 0
        ? Math.round((completedEstimatedPoints / totalEstimatedPoints) * 100)
        : null,
  };

  const completionByCategory: CategoryCompletionMetric[] = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({
      category,
      total: stats.total,
      done: stats.done,
      completionPercent: Math.round((stats.done / stats.total) * 100),
    }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.category.localeCompare(b.category);
    });

  // --- 2. Team Workload Distribution (Strict Hour Validation) ---
  let validCapacitySum = 0;
  let validAssignedSum = 0;
  let membersWithCapacity = 0;
  const overloadedMemberIds: string[] = [];
  const helperCandidates: Array<{ id: string; availableHours: number; name: string }> = [];

  const members: MemberWorkloadInsight[] = teamMembers.map((member) => {
    const memberTasks = tasks.filter((t) => t.assigneeId === member.id);
    const completedTaskCount = memberTasks.filter((t) => t.status === 'done').length;
    const activeTaskCount = memberTasks.length - completedTaskCount;

    const estimatedMemberTasks = memberTasks.filter((t) => isValidStoryPoints(t.storyPoints));
    const assignedEstimatedPoints =
      estimatedMemberTasks.length > 0
        ? estimatedMemberTasks.reduce((sum, t) => sum + (t.storyPoints as number), 0)
        : null;

    if (hasValidHourPair(member)) {
      membersWithCapacity += 1;
      validCapacitySum += member.capacityHours;
      validAssignedSum += member.assignedHours;

      const availableHours = member.capacityHours - member.assignedHours;
      const ratio = member.assignedHours / member.capacityHours;
      const capacityStatus = classifyCapacityRatio(ratio);
      const utilizationPercent = Math.round(ratio * 100);

      if (capacityStatus === 'overloaded') {
        overloadedMemberIds.push(member.id);
      } else if (availableHours >= helperThreshold) {
        helperCandidates.push({
          id: member.id,
          availableHours,
          name: member.name,
        });
      }

      return {
        memberId: member.id,
        name: member.name,
        role: member.role,
        assignedTaskCount: memberTasks.length,
        completedTaskCount,
        activeTaskCount,
        assignedEstimatedPoints,
        capacityHours: member.capacityHours,
        assignedHours: member.assignedHours,
        availableHours,
        utilizationPercent,
        capacityStatus,
      };
    }

    // Invalid, negative, zero, missing, or non-finite hours -> strictly unavailable
    return {
      memberId: member.id,
      name: member.name,
      role: member.role,
      assignedTaskCount: memberTasks.length,
      completedTaskCount,
      activeTaskCount,
      assignedEstimatedPoints,
      capacityHours: null,
      assignedHours: null,
      availableHours: null,
      utilizationPercent: null,
      capacityStatus: 'unavailable',
    };
  });

  helperCandidates.sort((a, b) => {
    if (b.availableHours !== a.availableHours) return b.availableHours - a.availableHours;
    return a.id.localeCompare(b.id);
  });
  const availableHelperIds = helperCandidates.map((h) => h.id);

  // Aggregate utilization strictly as sum(valid assigned) / sum(valid capacity)
  const totalCapacityHours = membersWithCapacity > 0 ? validCapacitySum : null;
  const totalAssignedHours = membersWithCapacity > 0 ? validAssignedSum : null;
  const teamUtilizationPercent =
    membersWithCapacity > 0 && validCapacitySum > 0
      ? Math.round((validAssignedSum / validCapacitySum) * 100)
      : null;

  const dataCoverage: SprintDataCoverage = {
    tasksTotal: totalTasks,
    tasksWithDueDate,
    tasksWithStoryPoints: estimatedTaskCount,
    tasksWithUpdatedAt,
    tasksWithAssignee,
    membersTotal: teamMembers.length,
    membersWithCapacity,
  };

  // --- 3. Evidence-Based Recommendations (All 9 Approved Rules) ---
  const recommendations: SprintRecommendation[] = [];

  if (delays.overdueTaskKeys.length > 0) {
    recommendations.push({
      id: 'overdue-tasks',
      priority: 'high',
      title: `${delays.overdueTaskKeys.length} overdue unfinished task(s)`,
      reason: `Task(s) past due date: ${delays.overdueTaskKeys.join(', ')}.`,
      action: 'Review progress with assignees and decide whether to finish, re-scope, or update target dates.',
      evidenceKeys: [...delays.overdueTaskKeys],
    });
  }

  if (delays.explicitlyBlockedTaskKeys.length > 0) {
    recommendations.push({
      id: 'blocked-tasks',
      priority: 'high',
      title: `${delays.explicitlyBlockedTaskKeys.length} explicitly blocked task(s)`,
      reason: `Explicitly blocked: ${delays.explicitlyBlockedTaskKeys.join(', ')}.`,
      action: 'Resolve or escalate the blocking dependency before pulling new work.',
      evidenceKeys: [...delays.explicitlyBlockedTaskKeys],
    });
  }

  if (overloadedMemberIds.length > 0) {
    const overloadedDetails = overloadedMemberIds
      .map((id) => {
        const m = members.find((entry) => entry.memberId === id);
        return m ? `${m.name} (${m.utilizationPercent}%)` : id;
      })
      .join(', ');
    const topHelper = helperCandidates[0];
    const helperAction = topHelper
      ? `Consider checking if ${topHelper.name} (${topHelper.availableHours}h open) can help review or share eligible work.`
      : 'Review non-urgent items or redistribute work where skills match.';

    recommendations.push({
      id: 'capacity-overload',
      priority: 'high',
      title: `${overloadedMemberIds.length} team member(s) over capacity`,
      reason: `Assigned hours exceed available capacity for: ${overloadedDetails}.`,
      action: helperAction,
      evidenceKeys: [...overloadedMemberIds],
    });
  }

  if (delays.inReviewTaskKeys.length >= 2) {
    recommendations.push({
      id: 'review-bottleneck',
      priority: 'medium',
      title: `${delays.inReviewTaskKeys.length} tasks waiting in Review`,
      reason: `Active review queue: ${delays.inReviewTaskKeys.join(', ')}.`,
      action: 'Prioritize code/design reviews to move completed work to Done before starting new tasks.',
      evidenceKeys: [...delays.inReviewTaskKeys],
    });
  }

  const nearTermKeys = [...delays.dueSoonTaskKeys, ...delays.approachingTaskKeys];
  if (nearTermKeys.length > 0) {
    recommendations.push({
      id: 'approaching-deadlines',
      priority: 'medium',
      title: `${nearTermKeys.length} task(s) due within ${approachingDays} days`,
      reason: `Upcoming deadlines: ${nearTermKeys.join(', ')}.`,
      action: 'Confirm remaining effort fits the deadline and flag early risks.',
      evidenceKeys: nearTermKeys,
    });
  }

  if (delays.staleTaskKeys.length > 0) {
    recommendations.push({
      id: 'stale-tasks',
      priority: 'medium',
      title: `${delays.staleTaskKeys.length} stale unfinished task(s)`,
      reason: `No updates for at least ${staleDays} days: ${delays.staleTaskKeys.join(', ')}.`,
      action: 'Ask for a brief status check-in to confirm work is still moving.',
      evidenceKeys: [...delays.staleTaskKeys],
    });
  }

  if (delays.unassignedTaskKeys.length > 0) {
    recommendations.push({
      id: 'unassigned-work',
      priority: 'medium',
      title: `${delays.unassignedTaskKeys.length} unassigned unfinished task(s)`,
      reason: `Missing assignee on: ${delays.unassignedTaskKeys.join(', ')}.`,
      action: 'Assign owners manually so accountability and workload stay visible.',
      evidenceKeys: [...delays.unassignedTaskKeys],
    });
  }

  // Fallback count-based skew ONLY when zero valid hour-pairs exist
  if (membersWithCapacity === 0 && members.length >= 2) {
    const activeCounts = members.map((m) => m.activeTaskCount);
    const maxActive = Math.max(...activeCounts);
    const minActive = Math.min(...activeCounts);
    if (maxActive >= 3 && maxActive - minActive >= 2) {
      const busiest = members.filter((m) => m.activeTaskCount === maxActive);
      recommendations.push({
        id: 'task-count-skew',
        priority: 'medium',
        title: 'Active task-count imbalance detected',
        reason: `Based on task count, not hours: ${busiest
          .map((m) => `${m.name} (${m.activeTaskCount} active)`)
          .join(', ')} vs minimum ${minActive} active.`,
        action: 'Review task distribution manually (capacity hours are unavailable).',
        evidenceKeys: busiest.map((m) => m.memberId),
      });
    }
  }

  // Honest incomplete-data coverage notice
  const missingParts: string[] = [];
  if (totalTasks > 0 && tasksWithDueDate < totalTasks) {
    missingParts.push(`due dates (${tasksWithDueDate}/${totalTasks})`);
  }
  if (totalTasks > 0 && estimatedTaskCount < totalTasks) {
    missingParts.push(`story points (${estimatedTaskCount}/${totalTasks})`);
  }
  if (totalTasks > 0 && tasksWithUpdatedAt < totalTasks) {
    missingParts.push(`updatedAt timestamps (${tasksWithUpdatedAt}/${totalTasks})`);
  }
  if (teamMembers.length > 0 && membersWithCapacity < teamMembers.length) {
    missingParts.push(`valid capacity hours (${membersWithCapacity}/${teamMembers.length} members)`);
  }

  if (missingParts.length > 0) {
    recommendations.push({
      id: 'incomplete-data',
      priority: 'low',
      title: 'Some optional fields are missing',
      reason: `Limited data coverage for: ${missingParts.join(', ')}.`,
      action: 'Treat insights tied to missing fields as partial; no missing values were invented.',
      evidenceKeys: [],
    });
  }

  return {
    progress,
    workload: {
      members,
      totalCapacityHours,
      totalAssignedHours,
      teamUtilizationPercent,
      overloadedMemberIds,
      availableHelperIds,
    },
    delays,
    completionByCategory,
    recommendations,
    dataCoverage,
    mode: 'rule-based-local',
  };
}

/**
 * Formats a SprintInsightsReport into readable plain text for the AI Assistant UI.
 */
export function formatSprintInsightsText(report: SprintInsightsReport): string {
  const { progress, workload, delays, recommendations } = report;

  const taskPctText =
    progress.taskCompletionPercent !== null ? `${progress.taskCompletionPercent}%` : 'N/A';
  const pointPctText =
    progress.storyPointCompletionPercent !== null
      ? `${progress.storyPointCompletionPercent}%`
      : 'N/A';

  const lines: string[] = [
    '[Local Rule-Based Sprint Insights · Advisory Only]',
    '',
    'Sprint Progress (from current tasks only — separate from velocity history):',
    `• Task completion: ${progress.doneCount}/${progress.totalTasks} Done (${taskPctText})`,
    `• Story points: ${progress.completedEstimatedPoints}/${progress.totalEstimatedPoints} pts Done (${pointPctText}) · ${progress.inReviewEstimatedPoints} pts In Review`,
    `• Status counts: ${progress.todoCount} To Do, ${progress.inProgressCount} In Progress, ${progress.inReviewCount} In Review, ${progress.doneCount} Done`,
    '',
    'Team Workload:',
  ];

  if (workload.teamUtilizationPercent !== null) {
    lines.push(
      `• Aggregate utilization: ${workload.totalAssignedHours}h / ${workload.totalCapacityHours}h (${workload.teamUtilizationPercent}%)`
    );
  } else {
    lines.push('• Aggregate utilization: Unavailable (no valid capacity/assigned hour pairs).');
  }

  if (workload.overloadedMemberIds.length > 0) {
    const names = workload.overloadedMemberIds
      .map((id) => workload.members.find((m) => m.memberId === id))
      .filter((m): m is MemberWorkloadInsight => Boolean(m))
      .map((m) => `${m.name} (${m.assignedHours}h/${m.capacityHours}h, ${m.utilizationPercent}%)`)
      .join(', ');
    lines.push(`• Overloaded: ${names}`);
  } else {
    lines.push('• Overloaded: None detected from valid hour pairs.');
  }

  if (workload.availableHelperIds.length > 0) {
    const helpers = workload.availableHelperIds
      .map((id) => workload.members.find((m) => m.memberId === id))
      .filter((m): m is MemberWorkloadInsight => Boolean(m))
      .map((m) => `${m.name} (${m.availableHours}h open)`)
      .join(', ');
    lines.push(`• Available bandwidth (≥6h open): ${helpers}`);
  }

  lines.push(
    '',
    'Delay & Risk Patterns:',
    `• Overdue: ${delays.overdueTaskKeys.length} · Due soon (0–1d): ${delays.dueSoonTaskKeys.length} · Approaching (2–3d): ${delays.approachingTaskKeys.length}`,
    `• Blocked: ${delays.explicitlyBlockedTaskKeys.length} · At-risk: ${delays.atRiskTaskKeys.length} · In Review: ${delays.inReviewTaskKeys.length} · Stale: ${delays.staleTaskKeys.length}`
  );

  if (recommendations.length > 0) {
    lines.push('', `Recommendations (${recommendations.length}):`);
    for (const rec of recommendations) {
      lines.push(`• [${rec.priority.toUpperCase()}] ${rec.title} — ${rec.action}`);
    }
  }

  lines.push(
    '',
    'Note: Advisory only. No tasks are automatically assigned, updated, or reprioritized.'
  );

  return lines.join('\n');
}
