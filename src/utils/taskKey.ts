/**
 * TaskPilot AI — Demo Task Key Helper (taskKey.ts)
 * ----------------------------------------------------------------------------
 * Pure helper extracted from App.tsx so collision-safe Demo Mode key generation
 * can be unit tested directly without changing any UI behavior.
 */

import type { TaskItem } from '../types/index.ts';

/**
 * Generates a collision-safe Demo Mode task key (e.g. "TP-111") by scanning
 * existing TP-<number> keys and incrementing the highest number found.
 * In future Jira Mode, Jira itself assigns issue keys.
 */
export function getNextDemoTaskKey(existingTasks: readonly Pick<TaskItem, 'key'>[]): string {
  const maxNum = existingTasks.reduce((max, task) => {
    const match = /^TP-(\d+)$/.exec(task.key);
    if (!match) return max;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > max ? num : max;
  }, 100);
  return `TP-${maxNum + 1}`;
}
