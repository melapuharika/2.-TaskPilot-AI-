/**
 * TaskPilot AI — Team Attention Radar (attentionRadar.ts)
 * ----------------------------------------------------------------------------
 * Pure, deterministic, advisory-only risk detection service.
 *
 * Design principles:
 * - Zero network calls, zero Forge dependencies, zero AI guessing.
 * - Never mutates tasks, statuses, priorities, or team records.
 * - Uses an explicit `referenceDate` parameter so results are predictable and
 *   easy to unit-test (no hidden dependency on uncontrolled system clock).
 * - Skips rules whenever required evidence is missing (never invents dates,
 *   blockers, or capacity hours).
 * - Deduplicates alerts per (ruleId, entity) so the same warning never repeats.
 */

import type { AttentionSignal, TaskItem } from '../types/index.ts';

/** Narrow member shape so missing/null capacity is handled safely. */
export interface AttentionTeamMember {
  id: string;
  name: string;
  role?: string;
  capacityHours?: number | null;
  assignedHours?: number | null;
}

export interface AttentionRadarOptions {
  /** Reference date (Date or ISO string). Required for deterministic evaluation. */
  referenceDate: Date | string;
  /** Number of days ahead considered "approaching deadline" (default: 3). */
  approachingDeadlineDays?: number;
  /** Days without update before a task is considered "stale" (default: 7). */
  staleDaysThreshold?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses a Date or ISO string into a UTC day timestamp (midnight UTC).
 * Returns null when the input is missing or not a valid date.
 */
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

/**
 * Formats a UTC day timestamp back to YYYY-MM-DD for clear explanations.
 */
function formatUtcDay(utcDayMs: number): string {
  return new Date(utcDayMs).toISOString().slice(0, 10);
}

/**
 * Collects explicit blocker keys only (never infers blockers from free text).
 */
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
 * Analyzes tasks and team members to produce advisory, explainable attention
 * signals sorted by severity (high first).
 */
export function evaluateTeamAttention(
  tasks: readonly TaskItem[],
  teamMembers: readonly AttentionTeamMember[],
  options: AttentionRadarOptions
): AttentionSignal[] {
  const refDayMs = parseToUtcDayMs(options.referenceDate);
  if (refDayMs === null) {
    throw new Error('Attention Radar requires a valid referenceDate.');
  }

  const approachingDays = options.approachingDeadlineDays ?? 3;
  const staleDays = options.staleDaysThreshold ?? 7;

  const signals: AttentionSignal[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (signal: AttentionSignal) => {
    if (seenIds.has(signal.id)) return;
    seenIds.add(signal.id);
    signals.push(signal);
  };

  for (const task of tasks) {
    // Completed tasks are never flagged as overdue, approaching, stale, or blocked.
    if (task.status === 'done') continue;

    // 1. Overdue & Approaching Deadline (only when a valid dueDate exists)
    const dueDayMs = parseToUtcDayMs(task.dueDate);
    if (dueDayMs !== null) {
      const diffDays = Math.round((dueDayMs - refDayMs) / MS_PER_DAY);
      const dueLabel = formatUtcDay(dueDayMs);

      if (diffDays < 0) {
        const daysOverdue = Math.abs(diffDays);
        pushUnique({
          id: `overdue:${task.key}`,
          ruleId: 'overdue',
          severity: 'high',
          title: `${task.key} is overdue`,
          explanation: `${task.key} was due on ${dueLabel} (${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue) and is still not completed.`,
          recommendedStep: 'Check current progress with the assignee and decide whether to finish, re-scope, or update the target date.',
          taskKey: task.key,
          assigneeId: task.assigneeId,
          evidence: { dueDate: dueLabel, daysOverdue },
        });
      } else if (diffDays <= approachingDays) {
        const timingText =
          diffDays === 0
            ? 'due today'
            : `due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
        pushUnique({
          id: `approaching-deadline:${task.key}`,
          ruleId: 'approaching-deadline',
          severity: 'medium',
          title: `${task.key} deadline approaching`,
          explanation: `${task.key} is ${timingText} (${dueLabel}) and is still unfinished.`,
          recommendedStep: 'Confirm remaining work fits before the deadline or flag any early risks.',
          taskKey: task.key,
          assigneeId: task.assigneeId,
          evidence: { dueDate: dueLabel, daysRemaining: diffDays },
        });
      }
    }

    // 2. Stale Task (only when a valid updatedAt value exists)
    const updatedDayMs = parseToUtcDayMs(task.updatedAt);
    if (updatedDayMs !== null) {
      const daysSinceUpdate = Math.round((refDayMs - updatedDayMs) / MS_PER_DAY);
      if (daysSinceUpdate >= staleDays) {
        const updatedLabel = formatUtcDay(updatedDayMs);
        pushUnique({
          id: `stale:${task.key}`,
          ruleId: 'stale',
          severity: 'medium',
          title: `${task.key} has no recent updates`,
          explanation: `${task.key} has not been updated for ${daysSinceUpdate} days (last updated ${updatedLabel}).`,
          recommendedStep: 'Ask for a brief status check-in to confirm whether work is still moving or waiting on something.',
          taskKey: task.key,
          assigneeId: task.assigneeId,
          evidence: { updatedAt: updatedLabel, daysSinceUpdate },
        });
      }
    }

    // 3. Explicit Blocked Evidence Only (never guess from title/description text)
    const blockerKeys = getUniqueBlockerKeys(task);
    const hasExplicitBlockFlag = task.isBlocked === true || task.aiRiskFlag === 'blocked';
    if (hasExplicitBlockFlag || blockerKeys.length > 0) {
      const reason =
        blockerKeys.length > 0
          ? `${task.key} has explicit blocking issue link(s): ${blockerKeys.join(', ')}.`
          : `${task.key} is explicitly marked as blocked.`;

      pushUnique({
        id: `blocked:${task.key}`,
        ruleId: 'blocked',
        severity: 'high',
        title: `${task.key} is blocked`,
        explanation: reason,
        recommendedStep:
          blockerKeys.length > 0
            ? `Review the blocking issue(s) (${blockerKeys.join(', ')}) with the team to unblock ${task.key}.`
            : `Confirm the blocking reason with the assignee and identify what is needed to resume ${task.key}.`,
        taskKey: task.key,
        assigneeId: task.assigneeId,
        evidence: blockerKeys.length > 0 ? { blockerKeys } : {},
      });
    }
  }

  // 4. Team Overload (only when both assignedHours and valid positive capacityHours exist)
  for (const member of teamMembers) {
    const assigned = member.assignedHours;
    const capacity = member.capacityHours;

    if (
      typeof assigned !== 'number' ||
      typeof capacity !== 'number' ||
      !Number.isFinite(assigned) ||
      !Number.isFinite(capacity) ||
      capacity <= 0
    ) {
      continue;
    }

    if (assigned > capacity) {
      const utilizationPercent = Math.round((assigned / capacity) * 100);
      pushUnique({
        id: `team-overload:${member.id}`,
        ruleId: 'team-overload',
        severity: 'high',
        title: `${member.name} is over capacity`,
        explanation: `${member.name} has ${assigned}h assigned against ${capacity}h available capacity (${utilizationPercent}%).`,
        recommendedStep: 'Consider reviewing upcoming tasks or redistributing non-urgent work to preserve focus.',
        teamMemberId: member.id,
        assigneeId: member.id,
        evidence: {
          assignedHours: assigned,
          capacityHours: capacity,
          utilizationPercent,
        },
      });
    }
  }

  // High severity alerts first, preserving deterministic evaluation order within each tier.
  return signals.sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === 'high' ? -1 : 1;
  });
}
