import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSprintInsightsText,
  generateSprintInsights,
} from '../src/services/sprintInsightsEngine.ts';
import type { TaskItem, TeamMember } from '../src/types/index.ts';

const REF_DATE = '2026-12-20';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 't-1',
    key: 'TP-1',
    title: 'Task',
    description: 'Description',
    status: 'todo',
    priority: 'medium',
    assigneeId: 'm-1',
    category: 'Frontend',
    storyPoints: 4,
    dueDate: '2026-12-28',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
    ...overrides,
  };
}

function makeMember(overrides: Partial<TeamMember> = {}): TeamMember {
  return {
    id: 'm-1',
    name: 'Alex',
    initials: 'AX',
    role: 'Engineer',
    avatarColor: '#4f46e5',
    capacityHours: 40,
    assignedHours: 30,
    completedThisSprint: 0,
    activeTasks: 0,
    focusScore: null,
    availability: 'Available',
    ...overrides,
  };
}

test('separates task completion from story-point completion and tracks unestimated tasks honestly', () => {
  const tasks = [
    makeTask({ id: '1', key: 'T-1', status: 'done', storyPoints: 2 }),
    makeTask({ id: '2', key: 'T-2', status: 'done', storyPoints: 3 }),
    makeTask({ id: '3', key: 'T-3', status: 'review', storyPoints: 5 }),
    makeTask({ id: '4', key: 'T-4', status: 'in-progress', storyPoints: 10 }),
    makeTask({ id: '5', key: 'T-5', status: 'todo', storyPoints: null }), // unestimated
  ];

  const report = generateSprintInsights(tasks, [], { referenceDate: REF_DATE });

  assert.equal(report.mode, 'rule-based-local');
  assert.equal(report.progress.totalTasks, 5);
  assert.equal(report.progress.doneCount, 2);
  assert.equal(report.progress.taskCompletionPercent, 40); // 2/5
  assert.equal(report.progress.estimatedTaskCount, 4);
  assert.equal(report.progress.unestimatedTaskCount, 1);
  assert.equal(report.progress.totalEstimatedPoints, 20);
  assert.equal(report.progress.completedEstimatedPoints, 5);
  assert.equal(report.progress.inReviewEstimatedPoints, 5);
  assert.equal(report.progress.storyPointCompletionPercent, 25); // 5/20
  assert.ok(report.recommendations.some((r) => r.id === 'incomplete-data'));
});

test('handles empty tasks and empty team members safely without NaN', () => {
  const report = generateSprintInsights([], [], { referenceDate: REF_DATE });

  assert.equal(report.progress.totalTasks, 0);
  assert.equal(report.progress.taskCompletionPercent, null);
  assert.equal(report.progress.storyPointCompletionPercent, null);
  assert.equal(report.workload.totalCapacityHours, null);
  assert.equal(report.workload.totalAssignedHours, null);
  assert.equal(report.workload.teamUtilizationPercent, null);
  assert.deepEqual(report.workload.overloadedMemberIds, []);
  assert.deepEqual(report.workload.availableHelperIds, []);
  assert.deepEqual(report.completionByCategory, []);
  assert.deepEqual(report.recommendations, []);
});

test('validates hours strictly: invalid or negative values become unavailable and never produce helpers or overloads', () => {
  const members = [
    makeMember({ id: 'neg-assigned', name: 'NegA', assignedHours: -5, capacityHours: 40 }),
    makeMember({ id: 'zero-cap', name: 'ZeroC', assignedHours: 10, capacityHours: 0 }),
    makeMember({ id: 'neg-cap', name: 'NegC', assignedHours: 10, capacityHours: -40 }),
    makeMember({ id: 'nan-val', name: 'NaN', assignedHours: Number.NaN, capacityHours: 40 }),
    makeMember({ id: 'inf-val', name: 'Inf', assignedHours: 10, capacityHours: Number.POSITIVE_INFINITY }),
    makeMember({ id: 'null-cap', name: 'NullC', assignedHours: 20, capacityHours: null }),
  ];

  const report = generateSprintInsights([], members, { referenceDate: REF_DATE });

  assert.equal(report.dataCoverage.membersWithCapacity, 0);
  assert.equal(report.workload.totalCapacityHours, null);
  assert.equal(report.workload.totalAssignedHours, null);
  assert.equal(report.workload.teamUtilizationPercent, null);
  assert.deepEqual(report.workload.overloadedMemberIds, []);
  assert.deepEqual(report.workload.availableHelperIds, []);
  assert.ok(report.workload.members.every((m) => m.capacityStatus === 'unavailable'));
  assert.ok(report.workload.members.every((m) => m.availableHours === null && m.utilizationPercent === null));
  assert.equal(report.recommendations.some((r) => r.id === 'capacity-overload'), false);
});

test('calculates aggregate utilization using sum ratio, never averaging individual percentages', () => {
  const members = [
    makeMember({ id: 'm1', name: 'Small', assignedHours: 10, capacityHours: 10 }), // 100%
    makeMember({ id: 'm2', name: 'Large', assignedHours: 20, capacityHours: 100 }), // 20%
    makeMember({ id: 'm3', name: 'Invalid', assignedHours: 50, capacityHours: null }), // excluded
  ];

  const report = generateSprintInsights([], members, { referenceDate: REF_DATE });

  // True sum ratio: (10 + 20) / (10 + 100) = 30 / 110 = 27.27% -> 27% (NOT naive avg 60%)
  assert.equal(report.workload.totalAssignedHours, 30);
  assert.equal(report.workload.totalCapacityHours, 110);
  assert.equal(report.workload.teamUtilizationPercent, 27);
  assert.equal(report.dataCoverage.membersWithCapacity, 2);
});

test('applies capacity thresholds strictly to unrounded ratio (84.6% stays balanced even if displayed as 85%)', () => {
  const members = [
    makeMember({ id: 'u-846', name: 'Boundary', assignedHours: 84.6, capacityHours: 100 }),
    makeMember({ id: 'u-850', name: 'High85', assignedHours: 85, capacityHours: 100 }),
    makeMember({ id: 'u-100', name: 'Exact100', assignedHours: 100, capacityHours: 100 }),
    makeMember({ id: 'u-1001', name: 'Over', assignedHours: 100.1, capacityHours: 100 }),
    makeMember({ id: 'u-599', name: 'Under', assignedHours: 59.9, capacityHours: 100 }),
  ];

  const report = generateSprintInsights([], members, { referenceDate: REF_DATE });
  const byId = new Map(report.workload.members.map((m) => [m.memberId, m]));

  assert.equal(byId.get('u-846')?.utilizationPercent, 85); // rounded display
  assert.equal(byId.get('u-846')?.capacityStatus, 'balanced'); // unrounded 0.846 < 0.85!
  assert.equal(byId.get('u-850')?.capacityStatus, 'high-load');
  assert.equal(byId.get('u-100')?.capacityStatus, 'high-load');
  assert.equal(byId.get('u-1001')?.capacityStatus, 'overloaded');
  assert.equal(byId.get('u-599')?.capacityStatus, 'underutilized');
});

test('normalizes missing, null, and blank categories to Uncategorized', () => {
  const tasks = [
    makeTask({ id: '1', key: 'C-1', category: undefined as unknown as string, status: 'done' }),
    makeTask({ id: '2', key: 'C-2', category: null as unknown as string, status: 'todo' }),
    makeTask({ id: '3', key: 'C-3', category: '', status: 'todo' }),
    makeTask({ id: '4', key: 'C-4', category: '   ', status: 'done' }),
    makeTask({ id: '5', key: 'C-5', category: 'Backend', status: 'done' }),
  ];

  const report = generateSprintInsights(tasks, [], { referenceDate: REF_DATE });
  assert.deepEqual(report.completionByCategory, [
    { category: 'Uncategorized', total: 4, done: 2, completionPercent: 50 },
    { category: 'Backend', total: 1, done: 1, completionPercent: 100 },
  ]);
});

test('evaluates delay patterns, explicit blockers, task-count skew fallback, and immutability', () => {
  const tasks = [
    Object.freeze(makeTask({ id: '1', key: 'T-OVER', assigneeId: 'a', dueDate: '2026-12-18' })), // overdue
    Object.freeze(makeTask({ id: '2', key: 'T-SOON', assigneeId: 'a', dueDate: '2026-12-21', status: 'review' })), // due soon + review
    Object.freeze(makeTask({ id: '3', key: 'T-APP', assigneeId: 'a', dueDate: '2026-12-23', status: 'review' })), // approaching + review
    Object.freeze(makeTask({ id: '4', key: 'T-STALE', assigneeId: null, updatedAt: '2026-12-10T00:00:00Z' })), // stale + unassigned
    Object.freeze(makeTask({ id: '5', key: 'T-BLK', assigneeId: 'b', isBlocked: true, blockerKeys: ['T-OVER'] })), // blocked
    Object.freeze(makeTask({ id: '6', key: 'T-PROSE', assigneeId: 'b', title: 'Blocked in text only', status: 'done', dueDate: '2020-01-01' })), // done -> excluded
  ];
  const members = [
    Object.freeze(makeMember({ id: 'a', name: 'Alice', capacityHours: null, assignedHours: null })),
    Object.freeze(makeMember({ id: 'b', name: 'Bob', capacityHours: null, assignedHours: null })),
  ];

  const report = generateSprintInsights(tasks, members, { referenceDate: REF_DATE });

  assert.deepEqual(report.delays.overdueTaskKeys, ['T-OVER']);
  assert.deepEqual(report.delays.dueSoonTaskKeys, ['T-SOON']);
  assert.deepEqual(report.delays.approachingTaskKeys, ['T-APP']);
  assert.deepEqual(report.delays.staleTaskKeys, ['T-STALE']);
  assert.deepEqual(report.delays.explicitlyBlockedTaskKeys, ['T-BLK']);
  assert.deepEqual(report.delays.inReviewTaskKeys, ['T-SOON', 'T-APP']);
  assert.deepEqual(report.delays.unassignedTaskKeys, ['T-STALE']);

  const recIds = report.recommendations.map((r) => r.id);
  assert.ok(recIds.includes('overdue-tasks'));
  assert.ok(recIds.includes('blocked-tasks'));
  assert.ok(recIds.includes('review-bottleneck'));
  assert.ok(recIds.includes('approaching-deadlines'));
  assert.ok(recIds.includes('stale-tasks'));
  assert.ok(recIds.includes('unassigned-work'));
  assert.ok(recIds.includes('task-count-skew')); // active counts: Alice 3 vs Bob 1
  assert.ok(!recIds.includes('capacity-overload'));

  const text = formatSprintInsightsText(report);
  assert.match(text, /Advisory Only/);
  assert.match(text, /separate from velocity history/);
  assert.match(text, /No tasks are automatically assigned/);
});
