import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveDataSourceMode,
  getDataSource,
  getIntegrationStatusForMode,
} from '../src/services/serviceFactory.ts';
import { DEMO_INTEGRATION_STATUS, demoService } from '../src/services/demoService.ts';
import type { TaskItem, TeamMember } from '../src/types/index.ts';

test('serviceFactory keeps Demo Mode active and Jira Mode honestly disconnected', () => {
  assert.equal(getActiveDataSourceMode(), 'demo');
  assert.equal(getDataSource(), demoService);

  const demoStatus = getIntegrationStatusForMode('demo');
  assert.equal(demoStatus.mode, 'demo');
  assert.equal(demoStatus.connected, false);
  assert.equal(demoStatus.label, 'Demo Mode – Not Connected to Jira');

  const jiraStatus = getIntegrationStatusForMode('jira');
  assert.equal(jiraStatus.mode, 'jira');
  assert.equal(jiraStatus.connected, false);
  assert.equal(jiraStatus.siteUrl, null);
  assert.equal(jiraStatus.projectKey, null);
  assert.equal(jiraStatus.lastSyncedAt, null);

  // Returned status objects are copies, never exposing internal constants
  demoStatus.label = 'Mutated';
  assert.equal(DEMO_INTEGRATION_STATUS.label, 'Demo Mode – Not Connected to Jira');
});

test('demoService handles empty tasks and empty team members across all assistant routes', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const overload = await demoService.generateAssistantReply('Who is overloaded?', [], []);
    assert.equal(overload.suggestedSection, 'team-insights');
    assert.match(overload.text, /no team members are currently over 100% capacity/i);

    const risk = await demoService.generateAssistantReply('Any blocked tasks?', [], []);
    assert.equal(risk.suggestedSection, 'my-tasks');
    assert.match(risk.text, /No tasks are currently flagged as blocked or at risk/i);

    const standup = await demoService.generateAssistantReply('Draft a daily standup update', [], []);
    assert.equal(standup.suggestedSection, 'overview');
    assert.match(standup.text, /None yet/);
    assert.match(standup.text, /None currently/);
    assert.match(standup.text, /No blockers reported/);

    const snapshot = await demoService.generateAssistantReply('Summarize Sprint 14 progress', [], []);
    assert.equal(snapshot.suggestedSection, 'reports');
    assert.match(snapshot.text, /Total tasks: 0/);
    assert.match(snapshot.text, /Done: 0 \(0%\)/);

    const missingKey = await demoService.generateAssistantReply('Summarize TP-999', [], []);
    assert.equal(missingKey.suggestedSection, 'my-tasks');
    assert.match(missingKey.text, /currently no tasks loaded/i);

    const missingPriorityKey = await demoService.generateAssistantReply('Priority for TP-999', [], []);
    assert.equal(missingPriorityKey.suggestedSection, 'my-tasks');
    assert.match(missingPriorityKey.text, /currently no tasks loaded/i);

    const genericSummary = await demoService.generateAssistantReply('Summarize a task', [], []);
    assert.equal(genericSummary.suggestedSection, 'my-tasks');
    assert.match(genericSummary.text, /Please specify a task key/i);
    assert.match(genericSummary.text, /currently no tasks loaded/i);

    const signals = await demoService.getAttentionSignals([], [], '2026-12-20');
    assert.deepEqual(signals, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('demoService handles invalid/missing member capacity and fallback prompts safely', async () => {
  const tasks: TaskItem[] = [
    {
      id: 't-1',
      key: 'TP-501',
      title: 'Edge case task',
      description: '',
      status: 'in-progress',
      priority: 'high',
      assigneeId: null,
      category: 'Backend',
      storyPoints: null,
      dueDate: null,
      sprint: null,
    },
  ];
  const members: TeamMember[] = [
    {
      id: 'm-1',
      name: 'Null Cap',
      initials: 'NC',
      role: 'Engineer',
      avatarColor: '#111111',
      capacityHours: null,
      assignedHours: null,
      completedThisSprint: 0,
      activeTasks: 1,
      focusScore: null,
      availability: 'Unknown',
    },
    {
      id: 'm-2',
      name: 'Zero Cap',
      initials: 'ZC',
      role: 'Engineer',
      avatarColor: '#222222',
      capacityHours: 0,
      assignedHours: 20,
      completedThisSprint: 0,
      activeTasks: 0,
      focusScore: null,
      availability: 'Unknown',
    },
  ];

  const overload = await demoService.generateAssistantReply('Check workload capacity', tasks, members);
  assert.equal(overload.suggestedSection, 'team-insights');
  assert.doesNotMatch(overload.text, /NaN|Infinity/);
  assert.match(overload.text, /no team members are currently over 100% capacity/i);

  // Unrecognized prompt falls back cleanly to local simulation guide
  const fallback = await demoService.generateAssistantReply('Tell me a random joke about coffee', tasks, members);
  assert.equal(fallback.suggestedSection, 'overview');
  assert.match(fallback.text, /\[Demo AI Reply — Local Simulation\]/);
  assert.match(fallback.text, /I analyzed your current demo workspace \(1 tasks, 0 done, 0 flagged\)/);
  assert.match(fallback.text, /no paid AI APIs/i);
});

test('demoService getters return isolated copies and never mutate source datasets', async () => {
  const [settings1, tasks1, members1, velocity1, activity1, insights1, reports1, prompts1] =
    await Promise.all([
      demoService.getInitialSettings(),
      demoService.getTasks(),
      demoService.getTeamMembers(),
      demoService.getVelocity(),
      demoService.getActivity(),
      demoService.getAIInsights(),
      demoService.getReports(),
      demoService.getPromptSuggestions(),
    ]);

  // Mutate returned copies aggressively
  settings1.workspaceName = 'HACKED';
  settings1.notifications.dailyDigest = false;
  tasks1[0].title = 'MUTATED TITLE';
  members1[0].name = 'MUTATED MEMBER';
  velocity1[0].completed = 999;
  activity1[0].actor = 'MUTATED ACTOR';
  insights1[0].title = 'MUTATED INSIGHT';
  reports1[0].title = 'MUTATED REPORT';
  prompts1.push('MUTATED PROMPT');

  const [settings2, tasks2, members2, velocity2, activity2, insights2, reports2, prompts2] =
    await Promise.all([
      demoService.getInitialSettings(),
      demoService.getTasks(),
      demoService.getTeamMembers(),
      demoService.getVelocity(),
      demoService.getActivity(),
      demoService.getAIInsights(),
      demoService.getReports(),
      demoService.getPromptSuggestions(),
    ]);

  assert.notEqual(settings2.workspaceName, 'HACKED');
  assert.equal(settings2.notifications.dailyDigest, true);
  assert.notEqual(tasks2[0].title, 'MUTATED TITLE');
  assert.notEqual(members2[0].name, 'MUTATED MEMBER');
  assert.notEqual(velocity2[0].completed, 999);
  assert.notEqual(activity2[0].actor, 'MUTATED ACTOR');
  assert.notEqual(insights2[0].title, 'MUTATED INSIGHT');
  assert.notEqual(reports2[0].title, 'MUTATED REPORT');
  assert.equal(prompts2.includes('MUTATED PROMPT'), false);
});
