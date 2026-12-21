import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_INTEGRATION_STATUS,
} from '../src/services/demoService.ts';
import {
  DEMO_TASKS,
  DEMO_TEAM_MEMBERS,
} from '../src/data/mockData.ts';
import {
  formatDailyStandupReportText,
  generateDailyStandupReport,
} from '../src/services/standupReportEngine.ts';
import type { IntegrationStatus, TaskItem, TeamMember } from '../src/types/index.ts';

function makeTask(overrides: Partial<TaskItem> & Pick<TaskItem, 'id' | 'key'>): TaskItem {
  return {
    title: `Task ${overrides.key}`,
    description: `Description for ${overrides.key}`,
    status: 'todo',
    priority: 'medium',
    assigneeId: 'tm-1',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-25',
    sprint: 'Sprint 14',
    ...overrides,
  };
}

function makeMember(overrides: Partial<TeamMember> & Pick<TeamMember, 'id' | 'name'>): TeamMember {
  return {
    initials: overrides.name.slice(0, 2).toUpperCase(),
    role: 'Engineer',
    avatarColor: '#4f46e5',
    capacityHours: 40,
    assignedHours: 30,
    completedThisSprint: 0,
    activeTasks: 1,
    focusScore: 85,
    availability: 'Available',
    ...overrides,
  };
}

test('generates deterministic report for Demo dataset with explicit referenceDate', () => {
  const report = generateDailyStandupReport(DEMO_TASKS, DEMO_TEAM_MEMBERS, {
    referenceDate: '2026-12-20',
    integrationStatus: DEMO_INTEGRATION_STATUS,
  });

  assert.equal(report.reportDate, '2026-12-20');
  assert.equal(report.dataSourceMode, 'demo');
  assert.equal(report.dataSourceLabel, 'Demo Mode – Sample Data (Not Connected to Jira)');
  assert.equal(report.mode, 'rule-based-local');

  assert.equal(report.completedTasks.length, 4);
  assert.equal(report.inProgressTasks.length, 2);
  assert.equal(report.inReviewTasks.length, 2);
  assert.equal(report.todoCount, 2);

  assert.deepEqual(
    report.blockedTasks.map((t) => t.key),
    ['TP-108']
  );
  assert.deepEqual(
    report.atRiskTasks.map((t) => t.key),
    ['TP-102']
  );

  // Sorted earliest-first (tie broken by key)
  assert.deepEqual(
    report.upcomingDeadlines.map((d) => d.key),
    ['TP-108', 'TP-102', 'TP-103', 'TP-104']
  );

  assert.equal(report.teamSummary.progress.doneCount, 4);
  assert.equal(report.teamSummary.progress.totalTasks, 10);
  assert.equal(report.teamSummary.progress.taskCompletionPercent, 40);
  assert.equal(report.teamSummary.progress.completedEstimatedPoints, 12);
  assert.equal(report.teamSummary.progress.totalEstimatedPoints, 40);
  assert.equal(report.teamSummary.progress.storyPointCompletionPercent, 30);
  assert.equal(report.teamSummary.totalAssignedHours, 163);
  assert.equal(report.teamSummary.totalCapacityHours, 189);
  assert.equal(report.teamSummary.teamUtilizationPercent, 86);
  assert.ok(report.teamSummary.overloadedMembers.some((m) => m.includes('Priya Nair')));
  assert.ok(report.teamSummary.availableHelpers.some((m) => m.includes('Sofia Patel')));
  assert.ok(report.teamSummary.availableHelpers.some((m) => m.includes('Alex Morgan')));
  assert.ok(report.teamSummary.availableHelpers.some((m) => m.includes('Marcus Reed')));

  assert.ok(
    report.missingDataNotes.some((n) =>
      n.includes('Missing updatedAt timestamps on 10/10 task(s)')
    )
  );

  const formatted = formatDailyStandupReportText(report);
  assert.match(formatted, /Data Source: Demo Mode – Sample Data \(Not Connected to Jira\)/);
  assert.match(formatted, /4\/10 Done \(40%\)/);
  assert.match(formatted, /12\/40 pts Done \(30%\)/);
  assert.match(formatted, /163h \/ 189h \(86%\)/);
  assert.doesNotMatch(formatted, /29\/40/); // never mixes historical DEMO_VELOCITY
});

test('never emits a connected Jira label without verified connected status and projectKey', () => {
  const omitted = generateDailyStandupReport([], [], { referenceDate: '2026-12-20' });
  assert.equal(omitted.dataSourceMode, 'demo');
  assert.equal(omitted.dataSourceLabel, 'Demo Mode – Sample Data (Not Connected to Jira)');

  const disconnectedJira: IntegrationStatus = {
    mode: 'jira',
    connected: false,
    label: 'Jira Mode – Disconnected',
    siteUrl: null,
    projectKey: 'ENG',
    lastSyncedAt: null,
    datasetVersion: null,
  };
  const discReport = generateDailyStandupReport([], [], {
    referenceDate: '2026-12-20',
    integrationStatus: disconnectedJira,
  });
  assert.equal(discReport.dataSourceMode, 'jira');
  assert.equal(discReport.dataSourceLabel, 'Jira Mode – Not Connected (No Live Data)');

  const blankProjectKeyJira: IntegrationStatus = {
    mode: 'jira',
    connected: true,
    label: 'Jira Connected?',
    siteUrl: 'https://example.atlassian.net',
    projectKey: '   ',
    lastSyncedAt: '2026-12-20T10:00:00Z',
    datasetVersion: '1',
  };
  const blankKeyReport = generateDailyStandupReport([], [], {
    referenceDate: '2026-12-20',
    integrationStatus: blankProjectKeyJira,
  });
  assert.equal(blankKeyReport.dataSourceLabel, 'Jira Mode – Not Connected (No Live Data)');
  assert.doesNotMatch(blankKeyReport.dataSourceLabel, /Jira Cloud \(Read-Only\)/);

  const verifiedJira: IntegrationStatus = {
    mode: 'jira',
    connected: true,
    label: 'Jira Connected',
    siteUrl: 'https://example.atlassian.net',
    projectKey: 'ENG',
    lastSyncedAt: '2026-12-20T10:00:00Z',
    datasetVersion: '1',
  };
  const connectedReport = generateDailyStandupReport([], [], {
    referenceDate: '2026-12-20',
    integrationStatus: verifiedJira,
  });
  assert.equal(connectedReport.dataSourceMode, 'jira');
  assert.equal(connectedReport.dataSourceLabel, 'Jira Cloud (Read-Only) · ENG');
});

test('reuses existing TaskItem.aiNote and does not infer blockers from description prose', () => {
  const tasks: TaskItem[] = [
    makeTask({
      id: 't1',
      key: 'TP-201',
      status: 'in-progress',
      description: 'This task sounds blocked in prose but has no blocker metadata.',
      aiNote: '   ',
    }),
    makeTask({
      id: 't2',
      key: 'TP-202',
      status: 'in-progress',
      isBlocked: true,
      blockerKeys: ['TP-200', 'TP-200', '  TP-199  ', ''],
      aiNote: 'Waiting on API schema sign-off.',
    }),
  ];

  const report = generateDailyStandupReport(tasks, [makeMember({ id: 'tm-1', name: 'Alex' })], {
    referenceDate: '2026-12-20',
  });

  assert.deepEqual(
    report.blockedTasks.map((t) => t.key),
    ['TP-202']
  );
  assert.deepEqual(report.blockedTasks[0].blockerKeys, ['TP-200', 'TP-199']);
  assert.equal(report.blockedTasks[0].explicitNote, 'Waiting on API schema sign-off.');

  const proseOnlyEntry = report.inProgressTasks.find((t) => t.key === 'TP-201');
  assert.ok(proseOnlyEntry);
  assert.equal(proseOnlyEntry.explicitNote, null);

  const formatted = formatDailyStandupReportText(report);
  assert.match(formatted, /\[blocked by: TP-200, TP-199\]/);
  assert.match(formatted, /Note: Waiting on API schema sign-off\./);
});

test('flags overdue low task and surfaces advisory priority raise without mutating priority', () => {
  const task = makeTask({
    id: 't1',
    key: 'TP-301',
    status: 'todo',
    priority: 'low',
    dueDate: '2026-12-18', // 2 days overdue relative to 2026-12-20
  });
  Object.freeze(task);

  const report = generateDailyStandupReport([task], [], { referenceDate: '2026-12-20' });

  assert.equal(task.priority, 'low');
  assert.equal(report.upcomingDeadlines.length, 1);
  assert.equal(report.upcomingDeadlines[0].bucket, 'overdue');
  assert.equal(report.upcomingDeadlines[0].dayOffset, -2);

  assert.equal(report.priorityRaises.length, 1);
  assert.equal(report.priorityRaises[0].taskKey, 'TP-301');
  assert.equal(report.priorityRaises[0].currentPriority, 'low');
  assert.equal(report.priorityRaises[0].suggestedPriority, 'high');

  const formatted = formatDailyStandupReportText(report);
  assert.match(formatted, /2 days overdue/);
  assert.match(formatted, /Advisory Priority Raise Suggestions \(1\):/);
  assert.match(formatted, /TP-301: Low → High/);
});

test('handles empty tasks and empty team cleanly without NaN and preserves empty-state text', () => {
  const report = generateDailyStandupReport([], [], { referenceDate: '2026-12-20' });
  const formatted = formatDailyStandupReportText(report);

  assert.equal(report.teamSummary.progress.taskCompletionPercent, null);
  assert.equal(report.teamSummary.progress.storyPointCompletionPercent, null);
  assert.equal(report.teamSummary.teamUtilizationPercent, null);
  assert.doesNotMatch(formatted, /NaN/);
  assert.match(formatted, /0\/0 Done \(N\/A\)/);
  assert.match(formatted, /0\/0 pts Done \(N\/A\)/);
  assert.match(formatted, /Team utilization: Unavailable \(no valid capacity hours\)\./);
  assert.match(formatted, /• None completed yet\./);
  assert.match(formatted, /• None currently in progress\./);
  assert.match(formatted, /• None currently in review\./);
  assert.match(formatted, /• No explicitly blocked tasks reported\./);
  assert.match(formatted, /• No explicitly at-risk tasks reported\./);
  assert.match(formatted, /• No overdue or upcoming deadlines within the selected window\./);
});

test('handles missing and invalid fields honestly', () => {
  const tasks: TaskItem[] = [
    makeTask({
      id: 't1',
      key: 'TP-401',
      title: '   ',
      description: '',
      assigneeId: null,
      dueDate: '2026-02-30', // invalid calendar date
      storyPoints: null,
      status: 'in-progress',
    }),
  ];

  const report = generateDailyStandupReport(tasks, [], { referenceDate: '2026-12-20' });
  const entry = report.inProgressTasks[0];

  assert.equal(entry.title, 'Untitled task');
  assert.equal(entry.assigneeLabel, 'Unassigned');
  assert.equal(entry.dueDate, null);
  assert.equal(entry.storyPoints, null);
  assert.equal(report.upcomingDeadlines.length, 0);

  assert.ok(report.missingDataNotes.some((n) => n.includes('Missing title on 1 task(s)')));
  assert.ok(report.missingDataNotes.some((n) => n.includes('Missing description on 1 task(s)')));
  assert.ok(report.missingDataNotes.some((n) => n.includes('Missing or invalid due dates')));
  assert.ok(report.missingDataNotes.some((n) => n.includes('Unestimated story points')));
  assert.ok(report.missingDataNotes.some((n) => n.includes('Unassigned unfinished task(s): TP-401')));
});

test('applies consistent (+X more) truncation across all 8 sections and ignores invalid limits', () => {
  const tasks: TaskItem[] = [
    // 3 completed
    makeTask({ id: 'd1', key: 'TP-1', status: 'done' }),
    makeTask({ id: 'd2', key: 'TP-2', status: 'done' }),
    makeTask({ id: 'd3', key: 'TP-3', status: 'done' }),
    // 3 in-progress (also blocked, due soon, low priority -> raise, missing desc/due/points variations below)
    makeTask({
      id: 'p1',
      key: 'TP-4',
      status: 'in-progress',
      priority: 'low',
      dueDate: '2026-12-19',
      aiRiskFlag: 'blocked',
      title: '   ',
      description: '',
      storyPoints: null,
      assigneeId: null,
    }),
    makeTask({
      id: 'p2',
      key: 'TP-5',
      status: 'in-progress',
      priority: 'low',
      dueDate: '2026-12-19',
      aiRiskFlag: 'blocked',
    }),
    makeTask({
      id: 'p3',
      key: 'TP-6',
      status: 'in-progress',
      priority: 'low',
      dueDate: '2026-12-19',
      aiRiskFlag: 'blocked',
    }),
    // 3 review (also at-risk)
    makeTask({ id: 'r1', key: 'TP-7', status: 'review', aiRiskFlag: 'at-risk' }),
    makeTask({ id: 'r2', key: 'TP-8', status: 'review', aiRiskFlag: 'at-risk' }),
    makeTask({ id: 'r3', key: 'TP-9', status: 'review', aiRiskFlag: 'at-risk' }),
  ];

  const members: TeamMember[] = [
    makeMember({ id: 'tm-1', name: 'Alex', capacityHours: null, assignedHours: 10 }),
  ];

  const report = generateDailyStandupReport(tasks, members, { referenceDate: '2026-12-20' });
  const truncated = formatDailyStandupReportText(report, { maxItemsPerSection: 2 });

  // Each of the 8 multi-item sections must contain exactly 2 items + "(+X more)"
  const moreMatches = truncated.match(/• \(\+\d+ more\)/g) ?? [];
  assert.equal(moreMatches.length, 8, `Expected 8 truncated sections, got:\n${truncated}`);

  assert.match(truncated, /Completed Tasks \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(truncated, /In Progress Tasks \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(truncated, /In Review Tasks \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(truncated, /Blocked Tasks \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(truncated, /At-Risk Tasks \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(truncated, /Upcoming Deadlines \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/);
  assert.match(
    truncated,
    /Advisory Priority Raise Suggestions \(3\):\n• [^\n]+\n• [^\n]+\n• \(\+1 more\)/
  );
  assert.match(
    truncated,
    new RegExp(`Missing Data Notes \\(${report.missingDataNotes.length}\\):\\n• [^\\n]+\\n• [^\\n]+\\n• \\(\\+${report.missingDataNotes.length - 2} more\\)`)
  );

  // Invalid maxItemsPerSection falls back to default 10 (no truncation for 3 items)
  for (const invalid of [0, -1, 1.5]) {
    const fallbackText = formatDailyStandupReportText(report, { maxItemsPerSection: invalid });
    assert.doesNotMatch(fallbackText, /\(\+\d+ more\)/);
  }
});

test('does not mutate frozen input tasks or team members', () => {
  const tasks = DEMO_TASKS.map((t) => Object.freeze({ ...t }));
  const members = DEMO_TEAM_MEMBERS.map((m) => Object.freeze({ ...m }));
  Object.freeze(tasks);
  Object.freeze(members);

  const report = generateDailyStandupReport(tasks, members, {
    referenceDate: '2026-12-20',
    integrationStatus: DEMO_INTEGRATION_STATUS,
  });

  assert.equal(report.completedTasks.length, 4);
  assert.equal(tasks[0].status, 'done');
  assert.equal(members[1].assignedHours, 44);
});
