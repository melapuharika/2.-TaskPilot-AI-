import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';
import {
  extractProjectKeyFromForgeContext,
  resolveForgeRuntime,
  type ForgeBridgeAdapter,
} from '../src/services/forgeBridge.ts';
import {
  getActiveDataSourceMode,
  getDataSource,
  resolveRuntimeDataSource,
} from '../src/services/serviceFactory.ts';
import type { JiraDashboardPayload } from '../src/types/index.ts';

function makeValidPayload(projectKey: string): JiraDashboardPayload {
  return {
    projectKey,
    tasks: [
      {
        id: '1001',
        key: `${projectKey}-1`,
        title: 'Read-only Forge bridge task',
        description: 'Loaded through injected Forge bridge.',
        status: 'in-progress',
        priority: 'high',
        assigneeId: 'acct-1',
        category: 'Backend',
        storyPoints: 3,
        dueDate: '2026-12-25',
        sprint: 'Sprint 1',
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
    discoveredFields: { storyPointsFieldId: null, flaggedFieldId: null },
    meta: {
      mode: 'jira',
      readOnly: true,
      fetchedAt: '2026-12-21T16:00:00.000Z',
      requestedLimit: 50,
    },
  };
}

test('resolves valid jira:projectPage context into read-only Jira DataSource', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    let invokeCalls = 0;
    const bridge: ForgeBridgeAdapter = {
      getContext: async () => ({
        extension: {
          type: 'jira:projectPage',
          project: { id: '10000', key: '  ENG_2  ', type: 'software' },
        },
      }),
      invoke: async (functionKey, payload) => {
        invokeCalls += 1;
        assert.equal(functionKey, 'getDashboardData');
        assert.deepEqual(payload, { projectKey: 'ENG_2', limit: 25 });
        return { ok: true, data: makeValidPayload('ENG_2') };
      },
    };

    const resolved = await resolveRuntimeDataSource(bridge, { limit: 25 });
    assert.equal(resolved.mode, 'jira');
    if (resolved.mode === 'jira') {
      assert.equal(resolved.projectKey, 'ENG_2');
      assert.equal(Object.isFrozen(resolved.dataSource), true);

      const [tasks, members] = await Promise.all([
        resolved.dataSource.getTasks(),
        resolved.dataSource.getTeamMembers(),
      ]);
      assert.equal(invokeCalls, 1);
      assert.equal(tasks[0].key, 'ENG_2-1');
      assert.equal(members[0].capacityHours, null);
      assert.equal(members[0].focusScore, null);
      assert.deepEqual(await resolved.dataSource.getVelocity(), []);

      const status = await resolved.dataSource.getIntegrationStatus();
      assert.equal(status.connected, false);
      assert.equal(status.projectKey, 'ENG_2');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects invalid or missing project key without calling invoke', async () => {
  const invalidContexts: Array<{ label: string; context: unknown; expectedCode: string }> = [
    { label: 'null context', context: null, expectedCode: 'INVALID_CONTEXT' },
    { label: 'primitive context', context: 'ENG', expectedCode: 'INVALID_CONTEXT' },
    { label: 'missing extension', context: {}, expectedCode: 'INVALID_CONTEXT' },
    { label: 'missing project', context: { extension: {} }, expectedCode: 'INVALID_CONTEXT' },
    {
      label: 'missing key',
      context: { extension: { project: {} } },
      expectedCode: 'INVALID_INPUT',
    },
    {
      label: 'empty key',
      context: { extension: { project: { key: '   ' } } },
      expectedCode: 'INVALID_INPUT',
    },
    {
      label: 'lowercase key',
      context: { extension: { project: { key: 'tp' } } },
      expectedCode: 'INVALID_INPUT',
    },
    {
      label: 'injection payload',
      context: { extension: { project: { key: 'TP; DROP TABLE' } } },
      expectedCode: 'INVALID_INPUT',
    },
    {
      label: 'overlong key',
      context: { extension: { project: { key: 'A'.repeat(21) } } },
      expectedCode: 'INVALID_INPUT',
    },
  ];

  for (const item of invalidContexts) {
    let invokeCalls = 0;
    const direct = extractProjectKeyFromForgeContext(item.context);
    assert.equal(direct.ok, false, `Expected failure for ${item.label}`);

    const resolved = await resolveForgeRuntime({
      getContext: async () => item.context,
      invoke: async () => {
        invokeCalls += 1;
        return { ok: true, data: {} };
      },
    });

    assert.equal(resolved.mode, 'jira-error', `Expected jira-error for ${item.label}`);
    if (resolved.mode === 'jira-error') {
      assert.equal(resolved.code, item.expectedCode);
      assert.equal(resolved.message.includes('DROP TABLE'), false);
    }
    assert.equal('dataSource' in resolved, false);
    assert.equal(invokeCalls, 0);
  }
});

test('outside Forge preserves standalone Demo Mode behavior identically', async () => {
  const resUndefined = await resolveRuntimeDataSource(undefined);
  const resNull = await resolveRuntimeDataSource(null);

  assert.equal(resUndefined.mode, 'demo');
  assert.equal(resNull.mode, 'demo');
  if (resUndefined.mode === 'demo' && resNull.mode === 'demo') {
    assert.equal(resUndefined.dataSource, demoService);
    assert.equal(resNull.dataSource, demoService);
  }

  assert.equal(getActiveDataSourceMode(), 'demo');
  assert.equal(getDataSource(), demoService);
});

test('Jira context errors return sanitized jira-error with NO Demo data fallback', async () => {
  let invokeCalls = 0;
  const throwingBridge: ForgeBridgeAdapter = {
    getContext: async () => {
      throw new Error('SECRET_HOST_TOKEN_LEAK');
    },
    invoke: async () => {
      invokeCalls += 1;
      return { ok: true, data: {} };
    },
  };

  const resolvedThrow = await resolveRuntimeDataSource(throwingBridge);
  assert.equal(resolvedThrow.mode, 'jira-error');
  if (resolvedThrow.mode === 'jira-error') {
    assert.equal(resolvedThrow.code, 'BRIDGE_ERROR');
    assert.equal(resolvedThrow.message.includes('SECRET_HOST_TOKEN_LEAK'), false);
  }
  assert.equal('dataSource' in resolvedThrow, false);
  assert.equal(invokeCalls, 0);

  // Malformed bridge object also refuses to fall back to Demo Mode
  const resolvedBadBridge = await resolveRuntimeDataSource(
    { getContext: null, invoke: null } as unknown as ForgeBridgeAdapter
  );
  assert.equal(resolvedBadBridge.mode, 'jira-error');
  if (resolvedBadBridge.mode === 'jira-error') {
    assert.equal(resolvedBadBridge.code, 'BRIDGE_ERROR');
  }
  assert.equal('dataSource' in resolvedBadBridge, false);
});
