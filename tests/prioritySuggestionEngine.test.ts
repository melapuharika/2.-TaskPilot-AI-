import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPrioritySuggestionsBatchText,
  formatPrioritySuggestionText,
  suggestTaskPriorities,
  suggestTaskPriority,
} from '../src/services/prioritySuggestionEngine.ts';
import type { TaskItem } from '../src/types/index.ts';

const REF_DATE = '2026-12-20';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 't-1',
    key: 'TP-1',
    title: 'Sample task',
    description: 'Clean task description.',
    status: 'in-progress',
    priority: 'low',
    assigneeId: 'tm-1',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-30',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
    ...overrides,
  };
}

test('todo + due in 2 days scores 2 with HIGH priority floor', () => {
  const result = suggestTaskPriority(
    makeTask({ status: 'todo', priority: 'low', dueDate: '2026-12-22' }),
    { referenceDate: REF_DATE }
  );

  assert.equal(result.urgencyScore, 2);
  assert.equal(result.suggestedPriority, 'high');
  assert.equal(result.changeDirection, 'raise');
  assert.deepEqual(
    result.evidence.map((e) => [e.factor, e.points]),
    [
      ['deadline-approaching', 1],
      ['not-started-near-due', 1],
    ]
  );
});

test('todo + due in 3 days scores 1 with MEDIUM priority floor', () => {
  const result = suggestTaskPriority(
    makeTask({ status: 'todo', priority: 'low', dueDate: '2026-12-23' }),
    { referenceDate: REF_DATE }
  );

  assert.equal(result.urgencyScore, 1);
  assert.equal(result.suggestedPriority, 'medium');
  assert.equal(result.changeDirection, 'raise');
  assert.deepEqual(
    result.evidence.map((e) => [e.factor, e.points]),
    [['deadline-approaching', 1]]
  );
});

test('todo + due tomorrow (and today) scores 3 with HIGH priority floor', () => {
  const tomorrow = suggestTaskPriority(
    makeTask({ status: 'todo', priority: 'low', dueDate: '2026-12-21' }),
    { referenceDate: REF_DATE }
  );
  const today = suggestTaskPriority(
    makeTask({ status: 'todo', priority: 'low', dueDate: '2026-12-20' }),
    { referenceDate: REF_DATE }
  );

  assert.equal(tomorrow.urgencyScore, 3);
  assert.equal(tomorrow.suggestedPriority, 'high');
  assert.equal(tomorrow.changeDirection, 'raise');

  assert.equal(today.urgencyScore, 3);
  assert.equal(today.suggestedPriority, 'high');
  assert.equal(today.changeDirection, 'raise');
});

test('todo + due in 4 days scores 0 with LOW floor', () => {
  const result = suggestTaskPriority(
    makeTask({ status: 'todo', priority: 'medium', dueDate: '2026-12-24' }),
    { referenceDate: REF_DATE }
  );

  assert.equal(result.urgencyScore, 0);
  assert.equal(result.suggestedPriority, 'medium'); // conservative keep
  assert.equal(result.changeDirection, 'keep');
});

test('overdue + explicit blocker scores 5 with URGENT priority floor', () => {
  const result = suggestTaskPriority(
    makeTask({
      status: 'in-progress',
      priority: 'low',
      dueDate: '2026-12-18',
      isBlocked: true,
      blockerKeys: ['TP-99'],
    }),
    { referenceDate: REF_DATE }
  );

  assert.equal(result.urgencyScore, 5);
  assert.equal(result.suggestedPriority, 'urgent');
  assert.equal(result.changeDirection, 'raise');
  assert.deepEqual(
    result.evidence.map((e) => [e.factor, e.points]),
    [
      ['overdue', 3],
      ['explicit-blocker', 2],
    ]
  );

  const text = formatPrioritySuggestionText(result);
  assert.match(text, /Advisory Only/);
  assert.match(text, /Low → Urgent/);
  assert.match(text, /not modified automatically/);
});

test('completed tasks always return keep with urgencyScore 0', () => {
  const result = suggestTaskPriority(
    makeTask({
      status: 'done',
      priority: 'low',
      dueDate: '2026-12-01',
      isBlocked: true,
      blockerKeys: ['TP-50'],
      updatedAt: '2026-11-01T00:00:00Z',
    }),
    { referenceDate: REF_DATE }
  );

  assert.equal(result.urgencyScore, 0);
  assert.equal(result.currentPriority, 'low');
  assert.equal(result.suggestedPriority, 'low');
  assert.equal(result.changeDirection, 'keep');
  assert.equal(result.evidence[0].factor, 'completed');
});

test('handles missing and invalid dates safely without generating urgency points', () => {
  for (const dueDate of [null, '', '   ', '2026-02-31', 'not-a-date']) {
    const result = suggestTaskPriority(makeTask({ dueDate, updatedAt: 'invalid' }), {
      referenceDate: REF_DATE,
    });
    assert.equal(result.urgencyScore, 0);
    assert.ok(result.missingFields.includes('dueDate'));
  }
});

test('never infers blockers from free-text descriptions and counts at-risk only when not blocked', () => {
  const proseOnly = suggestTaskPriority(
    makeTask({
      title: 'Blocked waiting for external review',
      description: 'This prose mentions blocked twice but has no explicit blocker flag.',
      aiRiskFlag: 'none',
      isBlocked: false,
      blockerKeys: [],
    }),
    { referenceDate: REF_DATE }
  );
  assert.equal(proseOnly.urgencyScore, 0);

  const atRiskOnly = suggestTaskPriority(makeTask({ aiRiskFlag: 'at-risk' }), {
    referenceDate: REF_DATE,
  });
  assert.equal(atRiskOnly.urgencyScore, 1);
  assert.equal(atRiskOnly.evidence[0].factor, 'at-risk-flag');

  const blockedAndAtRisk = suggestTaskPriority(
    makeTask({ aiRiskFlag: 'at-risk', isBlocked: true }),
    { referenceDate: REF_DATE }
  );
  assert.equal(blockedAndAtRisk.urgencyScore, 2);
  assert.deepEqual(
    blockedAndAtRisk.evidence.map((e) => e.factor),
    ['explicit-blocker']
  );
});

test('applies stale (7-day boundary) and unassigned high-effort (>= 5 pts) rules accurately', () => {
  const fresh6 = suggestTaskPriority(makeTask({ updatedAt: '2026-12-14T12:00:00Z' }), {
    referenceDate: REF_DATE,
  });
  const stale7 = suggestTaskPriority(makeTask({ updatedAt: '2026-12-13T12:00:00Z' }), {
    referenceDate: REF_DATE,
  });
  const unassignedBig = suggestTaskPriority(makeTask({ assigneeId: null, storyPoints: 5 }), {
    referenceDate: REF_DATE,
  });
  const unassignedSmall = suggestTaskPriority(makeTask({ assigneeId: null, storyPoints: 3 }), {
    referenceDate: REF_DATE,
  });

  assert.equal(fresh6.urgencyScore, 0);
  assert.equal(stale7.urgencyScore, 1);
  assert.equal(unassignedBig.urgencyScore, 1);
  assert.equal(unassignedSmall.urgencyScore, 0);
});

test('never automatically downgrades priority and never mutates frozen input', () => {
  const frozen = Object.freeze(
    makeTask({ priority: 'high', dueDate: '2026-12-30', aiRiskFlag: 'none' })
  );
  const result = suggestTaskPriority(frozen, { referenceDate: REF_DATE });

  assert.equal(result.urgencyScore, 0);
  assert.equal(result.currentPriority, 'high');
  assert.equal(result.suggestedPriority, 'high');
  assert.equal(result.changeDirection, 'keep');
  assert.equal(frozen.priority, 'high');
});

test('sorts batch suggestions with raise results first, then highest urgencyScore', () => {
  const tasks = [
    makeTask({ id: '1', key: 'TP-KEEP-HIGH', priority: 'urgent', dueDate: '2026-12-18', isBlocked: true }), // keep, score 5
    makeTask({ id: '2', key: 'TP-RAISE-2', status: 'todo', priority: 'low', dueDate: '2026-12-22' }), // raise, score 2
    makeTask({ id: '3', key: 'TP-RAISE-5', priority: 'low', dueDate: '2026-12-18', isBlocked: true }), // raise, score 5
    makeTask({ id: '4', key: 'TP-KEEP-0', priority: 'low', dueDate: '2026-12-30' }), // keep, score 0
  ];

  const sorted = suggestTaskPriorities(tasks, { referenceDate: REF_DATE });
  assert.deepEqual(
    sorted.map((r) => [r.taskKey, r.changeDirection, r.urgencyScore]),
    [
      ['TP-RAISE-5', 'raise', 5],
      ['TP-RAISE-2', 'raise', 2],
      ['TP-KEEP-HIGH', 'keep', 5],
      ['TP-KEEP-0', 'keep', 0],
    ]
  );

  const batchText = formatPrioritySuggestionsBatchText(sorted);
  assert.match(batchText, /Consider raising priority \(2\):/);
  assert.match(batchText, /Keep current priority \(2\):/);
});
