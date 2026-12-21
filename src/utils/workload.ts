/**
 * TaskPilot AI — Workload Validation Utilities (workload.ts)
 * ----------------------------------------------------------------------------
 * Shared pure helpers ensuring workload math, overload alerts, and helper
 * recommendations stay consistent across sprintInsightsEngine, demoService,
 * and TeamInsightsPage.
 *
 * Strict guarantees:
 * - Rejects NaN, Infinity, -Infinity, negative hours, zero/negative capacity, and nulls.
 * - Never invents missing capacity or availability values.
 */

import type { TeamMember } from '../types/index.ts';

export type ValidHourMember = TeamMember & {
  capacityHours: number;
  assignedHours: number;
};

export interface AvailableHelper {
  member: ValidHourMember;
  openHours: number;
}

/**
 * Returns true only when a team member has finite capacityHours > 0
 * AND finite assignedHours >= 0.
 */
export function hasValidHourPair(member: TeamMember): member is ValidHourMember {
  return (
    typeof member.capacityHours === 'number' &&
    Number.isFinite(member.capacityHours) &&
    member.capacityHours > 0 &&
    typeof member.assignedHours === 'number' &&
    Number.isFinite(member.assignedHours) &&
    member.assignedHours >= 0
  );
}

/**
 * Returns team members with valid hour pairs and at least `minOpenHours`
 * of open capacity, sorted descending by open hours (ties broken by name).
 */
export function getAvailableHelpers(
  members: readonly TeamMember[],
  minOpenHours = 6
): AvailableHelper[] {
  const safeThreshold =
    typeof minOpenHours === 'number' && Number.isFinite(minOpenHours) && minOpenHours >= 0
      ? minOpenHours
      : 6;

  return members
    .filter(hasValidHourPair)
    .map((member) => ({
      member,
      openHours: member.capacityHours - member.assignedHours,
    }))
    .filter((entry) => entry.openHours >= safeThreshold)
    .sort((a, b) => {
      if (b.openHours !== a.openHours) return b.openHours - a.openHours;
      return a.member.name.localeCompare(b.member.name);
    });
}

/**
 * Formats open hours cleanly without trailing ".0" decimals (e.g., 11 -> "11h", 7.5 -> "7.5h").
 */
export function formatOpenHours(hours: number): string {
  if (!Number.isFinite(hours)) return '0h';
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded}h`;
}
