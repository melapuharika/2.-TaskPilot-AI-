import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiraDataSource } from '../src/services/jiraDataSource.ts';
import { isJiraConnected, JiraClientError } from '../src/services/jiraService.ts';
import {
  getActiveDataSourceMode,
  getDataSource,
  getIntegrationStatusForMode,
} from '../src/services/serviceFactory.ts';
import { demoService } from '../src/services/demoService.ts';
import type { JiraDashboardPayload, ResolverResult } from '../src/types/index.ts';

function makeValidPayload(
  overrides: Partial<JiraDashboardPayload> = {}
): JiraDashboardPayload {
  return {
    projectKey: 'ENG',
    tasks: [
      {
        id: '10001',
        key: 'ENG-1',
        title: 'Wire read-only Jira dashboard adapter',
        description: 'Prepare offline TaskPilotDataSource implementation.',
        status: 'in-progress',
        priority: 'high',
        assigneeId: 'acct-1',
        category: 'Backend',
        storyPoints: 5,
        dueDate: '2026-12-20',
        sprint: 'Sprint 14',
        updatedAt: '2026-12-10T12:00:00Z',
        isBlocked: true,
        blockerKeys: ['ENG-9'],
      },
    ],
    teamMembers: [
      {
        id: 'acct-1',
        name: 'Asha Rao',
        initials: 'AR',
        role: 'Jira Member',
        avatarColor: '#4f46e5',
        capacityHours: null,
        assignedHours: null,
        completedThisSprint: 0,
        activeTasks: 1,
        focusScore: null,
        availability: 'Unknown',
      },
    ],
    attentionSignals: [],
    nextPageToken: null,
    truncated: false,
    discoveredFields: {
      storyPointsFieldId: 'customfield_10016',
      flaggedFieldId: 'customfield_10021',
    },
    meta: {
      mode: 'jira',
      readOnly: true,
      fetchedAt: '2026-12-21T06:00:00.000Z',
      requestedLimit: 50,
    },
    ...overrides,
  };
}

test('createJiraDataSource loads tasks and team members via injected invoke and coalesces concurrent calls', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    let invokeCount = 0;
    const capturedCalls: Array<{ key: string; payload: Record<string, unknown> | undefined }> = [];

    const adapter = createJiraDataSource({
      projectKey: 'ENG',
      limit: 25,
      nextPageToken: 'page-2',
      invoke: async (functionKey, payload) => {
        invokeCount += 1;
        capturedCalls.push({ key: functionKey, payload });
        const envelope: ResolverResult<JiraDashboardPayload> = {
          ok: true,
          data: makeValidPayload(),
        };
        return envelope;
      },
    });

    const [tasks, teamMembers] = await Promise.all([
      adapter.getTasks(),
      adapter.getTeamMembers(),
    ]);

    assert.equal(invokeCount, 1);
    assert.deepEqual(capturedCalls[0], {
      key: 'getDashboardData',
      payload: { projectKey: 'ENG', limit: 25, nextPageToken: 'page-2' },
    });

    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].key, 'ENG-1');
    assert.equal(teamMembers.length, 1);
    assert.equal(teamMembers[0].name, 'Asha Rao');
    assert.equal(teamMembers[0].capacityHours, null);
    assert.equal(teamMembers[0].assignedHours, null);
    assert.equal(teamMembers[0].focusScore, null);
    assert.equal(teamMembers[0].availability, 'Unknown');

    // Status remains honestly disconnected even after a mocked resolver payload
    const status = await adapter.getIntegrationStatus();
    assert.equal(status.mode, 'jira');
    assert.equal(status.connected, false);
    assert.equal(status.projectKey, 'ENG');
    assert.equal(status.lastSyncedAt, '2026-12-21T06:00:00.000Z');
    assert.match(status.label, /Not Connected/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('unavailable Jira metrics stay honestly empty or null and never fabricate demo data', async () => {
  // Even if a mocked upstream payload sneaks in numbers for capacity/assigned/focus,
  // the adapter keeps them null so unavailable metrics are never fabricated.
  const adapter = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({
      ok: true,
      data: makeValidPayload({
        teamMembers: [
          {
            id: 'acct-1',
            name: 'Asha Rao',
            initials: 'AR',
            role: 'Jira Member',
            avatarColor: '#4f46e5',
            capacityHours: 40,
            assignedHours: 38,
            completedThisSprint: 0,
            activeTasks: 1,
            focusScore: 95,
            availability: 'Unknown',
          },
        ],
      }),
    }),
  });

  const [velocity, activity, insights, reports, teamMembers, settings] = await Promise.all([
    adapter.getVelocity(),
    adapter.getActivity(),
    adapter.getAIInsights(),
    adapter.getReports(),
    adapter.getTeamMembers(),
    adapter.getInitialSettings(),
  ]);

  assert.deepEqual(velocity, []);
  assert.deepEqual(activity, []);
  assert.deepEqual(insights, []);
  assert.deepEqual(reports, []);
  assert.equal(teamMembers[0].capacityHours, null);
  assert.equal(teamMembers[0].assignedHours, null);
  assert.equal(teamMembers[0].focusScore, null);
  assert.equal(settings.userRole, 'Read-Only Preview');
  assert.equal(settings.notifications.dailyDigest, false);
});

test('propagates structured resolver errors and rejects malformed envelopes safely', async () => {
  const errorAdapter = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message: 'You do not have permission to read project issues in Jira.',
        status: 403,
      },
    }),
  });

  await assert.rejects(
    () => errorAdapter.getTasks(),
    (err: unknown) => {
      assert.ok(err instanceof JiraClientError);
      assert.equal(err.code, 'FORBIDDEN');
      assert.equal(err.status, 403);
      return true;
    }
  );

  const malformedAdapter = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({ ok: true, data: { invalid: true } }),
  });

  await assert.rejects(
    () => malformedAdapter.getTasks(),
    (err: unknown) => {
      assert.ok(err instanceof JiraClientError);
      assert.equal(err.code, 'MALFORMED_RESPONSE');
      return true;
    }
  );
});

test('adapter returns isolated copies, supports local advisory AI replies, and stays disconnected', async () => {
  const adapter = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({ ok: true, data: makeValidPayload() }),
  });

  const tasks = await adapter.getTasks();
  const team = await adapter.getTeamMembers();
  tasks[0].title = 'MUTATED COPY';
  const freshTasks = await adapter.getTasks();
  assert.equal(freshTasks[0].title, 'Wire read-only Jira dashboard adapter');

  const signals = await adapter.getAttentionSignals(freshTasks, team, '2026-12-21');
  assert.ok(signals.some((s) => s.ruleId === 'blocked' && s.taskKey === 'ENG-1'));
  assert.ok(signals.some((s) => s.ruleId === 'overdue' && s.taskKey === 'ENG-1'));

  const standupReply = await adapter.generateAssistantReply(
    'Generate daily standup and progress report',
    freshTasks,
    team
  );
  assert.equal(standupReply.suggestedSection, 'reports');
  assert.match(standupReply.text, /Jira Mode – Not Connected \(No Live Data\)/);
  assert.doesNotMatch(standupReply.text, /Jira Cloud \(Read-Only\)/);

  const summaryReply = await adapter.generateAssistantReply('Summarize ENG-1', freshTasks, team);
  assert.equal(summaryReply.suggestedSection, 'my-tasks');
  assert.match(summaryReply.text, /ENG-1: Wire read-only Jira dashboard adapter/);

  const missingReply = await adapter.generateAssistantReply('Summarize ENG-999', freshTasks, team);
  assert.match(missingReply.text, /not found in the loaded Jira issues/i);
});

test('adapter exposes strictly read-only TaskPilotDataSource methods and leaves Demo Mode unchanged', () => {
  const adapter = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({ ok: true, data: makeValidPayload() }),
  });

  assert.equal(Object.isFrozen(adapter), true);
  assert.deepEqual(
    Object.keys(adapter).sort(),
    [
      'generateAssistantReply',
      'getAIInsights',
      'getActivity',
      'getAttentionSignals',
      'getInitialSettings',
      'getIntegrationStatus',
      'getPaginationState',
      'getPromptSuggestions',
      'getReports',
      'getTasks',
      'getTeamMembers',
      'getVelocity',
    ]
  );

  // Confirm no write methods exist anywhere on the adapter
  for (const forbidden of [
    'addTask',
    'createTask',
    'updateTask',
    'updateTaskStatus',
    'deleteTask',
    'transitionIssue',
    'addComment',
  ]) {
    assert.equal(forbidden in adapter, false);
  }

  // Confirm global app wiring & Demo Mode remain completely unchanged
  assert.equal(isJiraConnected(), false);
  assert.equal(getActiveDataSourceMode(), 'demo');
  assert.equal(getDataSource(), demoService);
  assert.equal(getIntegrationStatusForMode('jira').connected, false);
  assert.equal(getIntegrationStatusForMode('demo').mode, 'demo');
});
