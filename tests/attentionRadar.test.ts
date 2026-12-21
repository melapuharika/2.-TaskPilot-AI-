import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTeamAttention } from '../src/services/attentionRadar.ts';
import type { TaskItem } from '../src/types/index.ts';

const REF_DATE = '2026-12-20';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 't-1',
    key: 'TP-1',
    title: 'Sample task',
    description: '',
    status: 'in-progress',
    priority: 'medium',
    assigneeId: 'u-1',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-30',
    sprint: 'Sprint 14',
    updatedAt: '2026-12-19T10:00:00Z',
    aiRiskFlag: 'none',
    ...overrides,
  };
}

test('flags overdue task when dueDate is before referenceDate and task is not done', () => {
  const signals = evaluateTeamAttention(
    [makeTask({ key: 'TP-10', dueDate: '2026-12-18', status: 'in-progress' })],
    [],
    { referenceDate: REF_DATE }
  );

  assert.equal(signals.length, 1);
  assert.equal(signals[0].ruleId, 'overdue');
  assert.equal(signals[0].severity, 'high');
  assert.equal(signals[0].taskKey, 'TP-10');
  assert.equal(signals[0].evidence.daysOverdue, 2);
  assert.match(signals[0].explanation, /2 days overdue/);
  assert.ok(signals[0].recommendedStep.length > 0);
});

test('never flags completed tasks as overdue, approaching, stale, or blocked', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({
        key: 'TP-DONE',
        status: 'done',
        dueDate: '2026-12-01',
        updatedAt: '2026-11-01T00:00:00Z',
        isBlocked: true,
        blockerKeys: ['TP-999'],
        aiRiskFlag: 'blocked',
      }),
    ],
    [],
    { referenceDate: REF_DATE }
  );

  assert.deepEqual(signals, []);
});

test('handles approaching deadline threshold and exact 3-day boundary', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({ id: 'a', key: 'TP-0D', dueDate: '2026-12-20' }), // today -> flag
      makeTask({ id: 'b', key: 'TP-3D', dueDate: '2026-12-23' }), // exact 3-day boundary -> flag
      makeTask({ id: 'c', key: 'TP-4D', dueDate: '2026-12-24' }), // 4 days -> do NOT flag
    ],
    [],
    { referenceDate: REF_DATE, approachingDeadlineDays: 3 }
  );

  const approaching = signals.filter((s) => s.ruleId === 'approaching-deadline');
  assert.deepEqual(
    approaching.map((s) => [s.taskKey, s.evidence.daysRemaining]),
    [
      ['TP-0D', 0],
      ['TP-3D', 3],
    ]
  );
  assert.equal(approaching[0].severity, 'medium');
  assert.match(approaching[0].explanation, /due today/);
});

test('ignores missing or invalid dueDate (never treated as overdue)', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({ id: '1', key: 'TP-NULL', dueDate: null }),
      makeTask({ id: '2', key: 'TP-EMPTY', dueDate: '' }),
      makeTask({ id: '3', key: 'TP-BAD', dueDate: '2026-02-31' }),
    ],
    [],
    { referenceDate: REF_DATE }
  );

  assert.deepEqual(signals, []);
});

test('detects stale task at exact 7-day threshold and ignores 6 days or missing updatedAt', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({ id: '1', key: 'TP-STALE7', updatedAt: '2026-12-13T12:00:00Z' }), // 7 days -> flag
      makeTask({ id: '2', key: 'TP-FRESH6', updatedAt: '2026-12-14T12:00:00Z' }), // 6 days -> ok
      makeTask({ id: '3', key: 'TP-NOUPD', updatedAt: undefined }),
      makeTask({ id: '4', key: 'TP-NULLUPD', updatedAt: null }),
      makeTask({ id: '5', key: 'TP-BADUPD', updatedAt: 'invalid-date' }),
    ],
    [],
    { referenceDate: REF_DATE, staleDaysThreshold: 7 }
  );

  assert.equal(signals.length, 1);
  assert.equal(signals[0].ruleId, 'stale');
  assert.equal(signals[0].taskKey, 'TP-STALE7');
  assert.equal(signals[0].evidence.daysSinceUpdate, 7);
});

test('detects explicit blocked evidence and deduplicates blocker keys', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({
        id: '1',
        key: 'TP-BLK-LINKS',
        isBlocked: true,
        blockerKeys: ['TP-200', 'TP-200', '  TP-201  ', ''],
      }),
      makeTask({
        id: '2',
        key: 'TP-BLK-FLAG',
        isBlocked: true,
        blockerKeys: [],
      }),
      makeTask({
        id: '3',
        key: 'TP-BLK-AI',
        aiRiskFlag: 'blocked',
      }),
    ],
    [],
    { referenceDate: REF_DATE }
  );

  assert.equal(signals.length, 3);
  assert.ok(signals.every((s) => s.ruleId === 'blocked' && s.severity === 'high'));
  assert.deepEqual(signals[0].evidence.blockerKeys, ['TP-200', 'TP-201']);
  assert.match(signals[0].explanation, /TP-200, TP-201/);
});

test('does not invent blockers from free text or non-blocked at-risk flags', () => {
  const signals = evaluateTeamAttention(
    [
      makeTask({
        key: 'TP-NO-FAKE-BLK',
        title: 'Blocked waiting for external approval',
        description: 'This task sounds blocked in prose, with no explicit flag or link.',
        aiRiskFlag: 'at-risk',
        isBlocked: false,
        blockerKeys: [],
      }),
    ],
    [],
    { referenceDate: REF_DATE }
  );

  assert.deepEqual(signals, []);
});

test('flags team overload only when assignedHours exceeds positive capacityHours', () => {
  const signals = evaluateTeamAttention(
    [],
    [
      { id: 'm-over', name: 'Priya', assignedHours: 44, capacityHours: 40 }, // 110% -> flag
      { id: 'm-exact', name: 'Daniel', assignedHours: 40, capacityHours: 40 }, // 100% -> ok
      { id: 'm-nullcap', name: 'Sofia', assignedHours: 24, capacityHours: null }, // missing -> skip
      { id: 'm-nocap', name: 'Marcus', assignedHours: 30, capacityHours: undefined }, // missing -> skip
      { id: 'm-nohrs', name: 'Alex', assignedHours: null, capacityHours: 36 }, // missing -> skip
      { id: 'm-zerocap', name: 'Zero', assignedHours: 10, capacityHours: 0 }, // invalid -> skip
    ],
    { referenceDate: REF_DATE }
  );

  assert.equal(signals.length, 1);
  assert.equal(signals[0].ruleId, 'team-overload');
  assert.equal(signals[0].teamMemberId, 'm-over');
  assert.equal(signals[0].evidence.utilizationPercent, 110);
});

test('deduplicates repeated signals and never mutates input tasks or members', () => {
  const task = Object.freeze(
    makeTask({ key: 'TP-DUP', dueDate: '2026-12-18', isBlocked: true })
  );
  const member = Object.freeze({
    id: 'm-dup',
    name: 'Priya',
    assignedHours: 44,
    capacityHours: 40,
  });

  const signals = evaluateTeamAttention([task, task], [member, member], {
    referenceDate: REF_DATE,
  });

  assert.equal(signals.length, 3); // 1 overdue + 1 blocked + 1 team-overload
  assert.equal(task.status, 'in-progress');
  assert.equal(member.assignedHours, 44);
});
