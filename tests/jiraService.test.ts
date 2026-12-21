import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeJiraClient, JIRA_FIELDS_PATH } from '../backend/src/forgeJiraClient.ts';
import { createResolverHandlers } from '../backend/src/resolverHandlers.ts';
import { demoService, DEMO_INTEGRATION_STATUS } from '../src/services/demoService.ts';
import {
  createJiraResolverClient,
  GET_DASHBOARD_DATA_RESOLVER_KEY,
  isJiraConnected,
  JIRA_INTEGRATION_PLACEHOLDER,
  JiraClientError,
  type InvokeResolverFn,
} from '../src/services/jiraService.ts';
import type { JiraDashboardPayload } from '../src/types/index.ts';

function makeValidPayload(overrides: Partial<JiraDashboardPayload> = {}): JiraDashboardPayload {
  return {
    projectKey: 'ENG',
    tasks: [],
    teamMembers: [],
    attentionSignals: [],
    nextPageToken: null,
    truncated: false,
    discoveredFields: {
      storyPointsFieldId: null,
      flaggedFieldId: null,
    },
    meta: {
      mode: 'jira',
      readOnly: true,
      fetchedAt: '2026-12-20T12:00:00.000Z',
      requestedLimit: 50,
    },
    ...overrides,
  };
}

test('createJiraResolverClient validates injected invoke function', () => {
  assert.throws(
    () => createJiraResolverClient(null as unknown as InvokeResolverFn),
    TypeError
  );
});

test('returns normalized read-only dashboard payload on successful resolver response', async () => {
  const calls: Array<{ key: string; payload?: Record<string, unknown> }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const client = createJiraResolverClient(async (key, payload) => {
      calls.push({ key, payload });
      return {
        ok: true,
        data: makeValidPayload({
          projectKey: 'ENG',
          nextPageToken: 'tok-2',
          truncated: true,
        }),
      };
    });

    const data = await client.getDashboardData({
      projectKey: 'ENG',
      limit: 20,
      nextPageToken: '  tok-1  ',
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].key, GET_DASHBOARD_DATA_RESOLVER_KEY);
    assert.deepEqual(calls[0].payload, {
      projectKey: 'ENG',
      limit: 20,
      nextPageToken: 'tok-1',
    });

    assert.equal(data.projectKey, 'ENG');
    assert.equal(data.meta.mode, 'jira');
    assert.equal(data.meta.readOnly, true);
    assert.equal(data.nextPageToken, 'tok-2');
    assert.equal(data.truncated, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('omits blank nextPageToken and optional limit when not provided', async () => {
  let capturedPayload: Record<string, unknown> | undefined;
  const client = createJiraResolverClient(async (_key, payload) => {
    capturedPayload = payload;
    return { ok: true, data: makeValidPayload() };
  });

  await client.getDashboardData({ projectKey: 'TP', nextPageToken: '   ' });
  assert.deepEqual(capturedPayload, { projectKey: 'TP' });
});

test('maps structured resolver error envelopes cleanly to JiraClientError', async () => {
  for (const [code, message, status] of [
    ['UNAUTHORIZED', 'Authentication required.', 401],
    ['FORBIDDEN', 'No access to project.', 403],
    ['RATE_LIMITED', 'Rate limit reached.', 429],
    ['INVALID_INPUT', 'Invalid project key.', undefined],
  ] as const) {
    const client = createJiraResolverClient(async () => ({
      ok: false,
      error: status === undefined ? { code, message } : { code, message, status },
    }));

    await assert.rejects(
      () => client.getDashboardData({ projectKey: 'SEC' }),
      (err: unknown) => {
        assert.ok(err instanceof JiraClientError);
        assert.equal(err.code, code);
        assert.equal(err.message, message);
        assert.equal(err.status, status);
        return true;
      }
    );
  }
});

test('sanitizes unexpected invoke exceptions without leaking sensitive details', async () => {
  for (const thrown of [new Error('SECRET_BRIDGE_TOKEN_123'), 'RAW_INTERNAL_STRING']) {
    const client = createJiraResolverClient(async () => {
      throw thrown;
    });

    await assert.rejects(
      () => client.getDashboardData({ projectKey: 'ERR' }),
      (err: unknown) => {
        assert.ok(err instanceof JiraClientError);
        assert.equal(err.code, 'UPSTREAM_ERROR');
        assert.ok(!err.message.includes('SECRET_BRIDGE_TOKEN_123'));
        assert.ok(!err.message.includes('RAW_INTERNAL_STRING'));
        assert.equal(
          err.message,
          'Unable to reach the Jira resolver right now. Please try again.'
        );
        return true;
      }
    );
  }
});

test('rejects invalid or malformed response envelopes with MALFORMED_RESPONSE', async () => {
  const valid = makeValidPayload();
  const malformedEnvelopes: unknown[] = [
    null,
    undefined,
    'not-an-object',
    [],
    {},
    { ok: 'yes' },
    { ok: true },
    { ok: true, data: { ...valid, tasks: 'bad' } },
    { ok: true, data: { ...valid, meta: { ...valid.meta, mode: 'demo' } } },
    { ok: true, data: { ...valid, meta: { ...valid.meta, readOnly: false } } },
    { ok: true, data: { ...valid, discoveredFields: null } },
    { ok: false, error: null },
    { ok: false, error: { code: 'MADE_UP_CODE', message: 'Oops' } },
    { ok: false, error: { code: 'FORBIDDEN', message: '   ' } },
  ];

  for (const envelope of malformedEnvelopes) {
    const client = createJiraResolverClient(async () => envelope);
    await assert.rejects(
      () => client.getDashboardData({ projectKey: 'BAD' }),
      (err: unknown) => {
        assert.ok(err instanceof JiraClientError);
        assert.equal(err.code, 'MALFORMED_RESPONSE');
        return true;
      }
    );
  }
});

test('round-trips seamlessly with backend resolverHandlers without any network call', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const mockJira = createForgeJiraClient(async (path) => {
      if (path === JIRA_FIELDS_PATH) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'customfield_10016', name: 'Story Points' }],
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          issues: [
            {
              id: '55',
              key: 'INT-1',
              fields: {
                summary: 'Offline contract check',
                status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                assignee: { accountId: 'acc-55', displayName: 'Daniel Kim' },
                customfield_10016: 3,
              },
            },
          ],
        }),
      };
    });

    const handlers = createResolverHandlers(mockJira, { referenceDate: '2026-12-20T12:00:00Z' });
    const frontendClient = createJiraResolverClient(async (key, payload) => {
      assert.equal(key, 'getDashboardData');
      return handlers.getDashboardData({ payload });
    });

    const data = await frontendClient.getDashboardData({ projectKey: 'INT' });
    assert.equal(data.projectKey, 'INT');
    assert.equal(data.tasks.length, 1);
    assert.equal(data.tasks[0].key, 'INT-1');
    assert.equal(data.tasks[0].storyPoints, 3);
    assert.equal(data.teamMembers[0].capacityHours, null);
    assert.equal(data.meta.readOnly, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('keeps Jira Mode disconnected and Demo Mode completely unchanged', async () => {
  assert.equal(isJiraConnected(), false);
  assert.equal(JIRA_INTEGRATION_PLACEHOLDER.mode, 'jira');
  assert.equal(JIRA_INTEGRATION_PLACEHOLDER.connected, false);
  assert.match(JIRA_INTEGRATION_PLACEHOLDER.label, /Not Connected/i);

  const demoStatus = await demoService.getIntegrationStatus();
  assert.equal(demoStatus.mode, 'demo');
  assert.equal(demoStatus.connected, false);
  assert.equal(demoStatus.label, DEMO_INTEGRATION_STATUS.label);

  const demoTasks = await demoService.getTasks();
  assert.equal(demoTasks.length, 10);
});

test('rejects malformed elements inside tasks, teamMembers, and attentionSignals arrays', async () => {
  const validTask = {
    id: 't-1',
    key: 'ENG-1',
    title: 'Valid task',
    description: '',
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    category: 'Backend',
    storyPoints: null,
    dueDate: null,
    sprint: null,
  };
  const validMember = {
    id: 'u-1',
    name: 'Alex Morgan',
    initials: 'AM',
    role: 'Jira Member',
    avatarColor: '#4f46e5',
    capacityHours: null,
    assignedHours: null,
    completedThisSprint: 0,
    activeTasks: 1,
    focusScore: null,
    availability: 'Unknown',
  };
  const validSignal = {
    id: 'overdue:ENG-1',
    ruleId: 'overdue',
    severity: 'high',
    title: 'ENG-1 is overdue',
    explanation: 'Due date passed.',
    recommendedStep: 'Follow up with assignee.',
    evidence: { dueDate: '2026-12-18', daysOverdue: 2 },
  };

  const badPayloads = [
    makeValidPayload({ tasks: [null as unknown as typeof validTask] }),
    makeValidPayload({ tasks: ['bad-task' as unknown as typeof validTask] }),
    makeValidPayload({ tasks: [{ ...validTask, status: 'not-a-status' } as unknown as typeof validTask] }),
    makeValidPayload({ tasks: [{ ...validTask, storyPoints: Number.NaN } as unknown as typeof validTask] }),
    makeValidPayload({ teamMembers: [null as unknown as typeof validMember] }),
    makeValidPayload({ teamMembers: [42 as unknown as typeof validMember] }),
    makeValidPayload({ teamMembers: [{ ...validMember, availability: 'Idle' } as unknown as typeof validMember] }),
    makeValidPayload({ teamMembers: [{ ...validMember, activeTasks: 'two' } as unknown as typeof validMember] }),
    makeValidPayload({ attentionSignals: [null as unknown as typeof validSignal] }),
    makeValidPayload({ attentionSignals: [{ ...validSignal, ruleId: 'guessed' } as unknown as typeof validSignal] }),
    makeValidPayload({ attentionSignals: [{ ...validSignal, severity: 'critical' } as unknown as typeof validSignal] }),
    makeValidPayload({ attentionSignals: [{ ...validSignal, evidence: null } as unknown as typeof validSignal] }),
  ];

  for (const bad of badPayloads) {
    const client = createJiraResolverClient(async () => ({ ok: true, data: bad }));
    await assert.rejects(
      () => client.getDashboardData({ projectKey: 'ENG' }),
      (err: unknown) => err instanceof JiraClientError && err.code === 'MALFORMED_RESPONSE'
    );
  }
});
