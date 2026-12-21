import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findTaskKeyInPrompt,
  formatTaskSummaryText,
  summarizeTask,
} from '../src/services/taskSummaryEngine.ts';
import type { TaskItem, TeamMember } from '../src/types/index.ts';

const REF_DATE = '2026-12-20';

const SAMPLE_TEAM: TeamMember[] = [
  {
    id: 'tm-1',
    name: 'Priya Nair',
    initials: 'PN',
    role: 'Frontend Engineer',
    avatarColor: '#0891b2',
    capacityHours: 40,
    assignedHours: 44,
    completedThisSprint: 0,
    activeTasks: 2,
    focusScore: 76,
    availability: 'Overloaded',
  },
];

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 't-1',
    key: 'TP-108',
    title: 'Refine team workload alert thresholds',
    description: 'Flag any team member whose assigned sprint hours exceed capacity. Secondary detail here.',
    status: 'review',
    priority: 'urgent',
    assigneeId: 'tm-1',
    category: 'Frontend',
    storyPoints: 5,
    dueDate: '2026-12-22',
    sprint: 'Sprint 14',
    aiRiskFlag: 'blocked',
    blockerKeys: ['TP-103'],
    ...overrides,
  };
}

test('summarizes a complete task strictly from available fields including explicit blocker and points', () => {
  const summary = summarizeTask(makeTask(), SAMPLE_TEAM, { referenceDate: REF_DATE });

  assert.equal(summary.taskKey, 'TP-108');
  assert.equal(summary.mode, 'rule-based-local');
  assert.equal(summary.headline, 'TP-108: Refine team workload alert thresholds');
  assert.deepEqual(summary.missingFields, []);
  assert.match(summary.briefSummary, /In Review/);
  assert.match(summary.briefSummary, /Urgent priority/);
  assert.match(summary.briefSummary, /Priya Nair/);
  assert.match(summary.briefSummary, /due in 2 days/);
  assert.match(summary.briefSummary, /Flag any team member whose assigned sprint hours exceed capacity\./);
  assert.ok(!summary.briefSummary.includes('Secondary detail here.'));
  assert.ok(summary.bullets.some((b) => b === 'Story points: 5'));
  assert.ok(summary.bullets.some((b) => b.includes('blocking issue(s): TP-103')));

  const text = formatTaskSummaryText(summary);
  assert.match(text, /\[Local Rule-Based Summary\]/);
  assert.ok(!text.includes('Missing details:'));
});

test('truncates long descriptions cleanly on a word boundary', () => {
  const longDesc =
    'This is an unusually detailed task description that explains several technical requirements across multiple modules and keeps going well beyond the maximum excerpt limit.';
  const summary = summarizeTask(makeTask({ description: longDesc }), SAMPLE_TEAM, {
    referenceDate: REF_DATE,
    maxDescriptionLength: 80,
  });

  const descBullet = summary.bullets.find((b) => b.startsWith('Description: ')) ?? '';
  const excerpt = descBullet.replace('Description: ', '');
  assert.ok(excerpt.endsWith('...'));
  assert.ok(excerpt.length <= 83);
});

test('handles missing and invalid fields honestly and lists missingFields', () => {
  const summary = summarizeTask(
    makeTask({
      title: '   ',
      description: '  ',
      assigneeId: null,
      dueDate: '2026-02-31', // impossible calendar date
      storyPoints: null,
      aiRiskFlag: 'none',
      blockerKeys: [],
    }),
    SAMPLE_TEAM,
    { referenceDate: REF_DATE }
  );

  assert.equal(summary.headline, 'TP-108: Untitled task');
  assert.deepEqual(summary.missingFields, ['title', 'description', 'assignee', 'dueDate']);
  assert.ok(summary.bullets.includes('Assignee: Unassigned'));
  assert.ok(summary.bullets.includes('Due date: No due date set'));
  assert.ok(summary.bullets.includes('Description: No description provided.'));
  assert.ok(!summary.bullets.some((b) => b.startsWith('Story points:')));

  const text = formatTaskSummaryText(summary);
  assert.match(text, /Missing details: title, description, assignee, due date\./);
});

test('never describes a completed task with a past due date as overdue', () => {
  const summary = summarizeTask(
    makeTask({ status: 'done', dueDate: '2026-12-10', aiRiskFlag: 'none', blockerKeys: [] }),
    SAMPLE_TEAM,
    { referenceDate: REF_DATE }
  );

  assert.ok(summary.bullets.includes('Due date: Completed (due 2026-12-10)'));
  assert.ok(!summary.briefSummary.includes('overdue'));
});

test('reports exact overdue, due today, and upcoming phrasing using referenceDate', () => {
  const overdue = summarizeTask(makeTask({ dueDate: '2026-12-19', status: 'in-progress' }), SAMPLE_TEAM, {
    referenceDate: REF_DATE,
  });
  const today = summarizeTask(makeTask({ dueDate: '2026-12-20', status: 'in-progress' }), SAMPLE_TEAM, {
    referenceDate: REF_DATE,
  });
  const upcoming = summarizeTask(makeTask({ dueDate: '2026-12-21', status: 'in-progress' }), SAMPLE_TEAM, {
    referenceDate: REF_DATE,
  });

  assert.match(overdue.briefSummary, /1 day overdue/);
  assert.match(today.briefSummary, /due today/);
  assert.match(upcoming.briefSummary, /due in 1 day/);
});

test('does not invent assignee names or blockers from prose text', () => {
  const summary = summarizeTask(
    makeTask({
      assigneeId: 'unknown-user-99',
      title: 'Blocked waiting on vendor',
      description: 'Seems blocked in prose only.',
      aiRiskFlag: 'at-risk',
      isBlocked: false,
      blockerKeys: [],
    }),
    SAMPLE_TEAM,
    { referenceDate: REF_DATE }
  );

  assert.ok(summary.bullets.includes('Assignee: Assigned (ID: unknown-user-99)'));
  assert.ok(!summary.bullets.some((b) => b.startsWith('Blocker:')));
});

test('prefers raw Jira statusName when present and never mutates frozen input', () => {
  const frozenTask = Object.freeze(makeTask({ statusName: 'Code Review' }));
  const summary = summarizeTask(frozenTask, SAMPLE_TEAM, { referenceDate: REF_DATE });

  assert.ok(summary.bullets.includes('Status: Code Review'));
  assert.equal(frozenTask.status, 'review');
});

test('findTaskKeyInPrompt extracts and uppercases task keys cleanly', () => {
  assert.equal(findTaskKeyInPrompt('Summarize TP-108'), 'TP-108');
  assert.equal(findTaskKeyInPrompt('Can you give a summary for tp-102?'), 'TP-102');
  assert.equal(findTaskKeyInPrompt('Check ENG_2-45 status'), 'ENG_2-45');
  assert.equal(findTaskKeyInPrompt('Summarize Sprint 14 progress'), null);
  assert.equal(findTaskKeyInPrompt('   '), null);
});
