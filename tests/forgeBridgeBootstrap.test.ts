import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialForgeBridge,
  isEmbeddedInIframe,
  withBridgeTimeout,
  type ForgeBridgeModuleLike,
} from '../src/services/forgeBridgeBootstrap.ts';
import { loadRuntimeDashboard } from '../src/services/runtimeState.ts';
import { demoService } from '../src/services/demoService.ts';
import type { JiraDashboardPayload } from '../src/types/index.ts';

function makeValidPayload(projectKey: string): JiraDashboardPayload {
  return {
    projectKey,
    tasks: [
      {
        id: '3001',
        key: `${projectKey}-1`,
        title: 'Loaded through Forge bridge bootstrap',
        description: 'Read-only issue loaded via getDashboardData.',
        status: 'in-progress',
        priority: 'high',
        assigneeId: 'acct-1',
        category: 'Frontend',
        storyPoints: 3,
        dueDate: '2026-12-28',
        sprint: 'Sprint 5',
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
      fetchedAt: '2026-12-22T00:00:00.000Z',
      requestedLimit: 50,
    },
  };
}

test('standalone browser mode returns null bridge and never loads @forge/bridge', async () => {
  const topWin = { self: {}, top: {} };
  topWin.top = topWin.self;
  assert.equal(isEmbeddedInIframe(topWin), false);
  assert.equal(isEmbeddedInIframe(null), false);

  let loadCalls = 0;
  const bridge = createInitialForgeBridge({
    win: topWin,
    loadModule: async () => {
      loadCalls += 1;
      return {};
    },
  });

  assert.equal(bridge, null);
  assert.equal(loadCalls, 0);

  // Confirm loadRuntimeDashboard stays in standalone Demo Mode cleanly
  const runtime = await loadRuntimeDashboard({ bridge });
  assert.equal(runtime.ok, true);
  if (runtime.ok) {
    assert.equal(runtime.runtimeMode, 'demo');
    assert.equal(runtime.dataSource, demoService);
  }
});

test('isEmbeddedInIframe returns true for different frames and cross-origin SecurityError', () => {
  assert.equal(isEmbeddedInIframe({ self: { id: 1 }, top: { id: 2 } }), true);

  const crossOriginWin = {
    self: { id: 1 },
    get top(): unknown {
      throw new Error('Blocked a frame with origin from accessing a cross-origin frame.');
    },
  };
  assert.equal(isEmbeddedInIframe(crossOriginWin), true);
});

test('iframe mode lazily initializes @forge/bridge, invokes getDashboardData, and enforces read-only allowlist', async () => {
  let loadCalls = 0;
  let contextCalls = 0;
  let invokeCalls = 0;
  let demoCalls = 0;

  const bridge = createInitialForgeBridge({
    isIframe: true,
    timeoutMs: 500,
    loadModule: async () => {
      loadCalls += 1;
      return {
        view: {
          getContext: async () => {
            contextCalls += 1;
            return { extension: { project: { key: 'ENG' } } };
          },
        },
        invoke: async (functionKey, payload) => {
          invokeCalls += 1;
          assert.equal(functionKey, 'getDashboardData');
          assert.deepEqual(payload, { projectKey: 'ENG' });
          return { ok: true, data: makeValidPayload('ENG') };
        },
      };
    },
  });

  assert.ok(bridge !== null);
  assert.equal(Object.isFrozen(bridge), true);
  // Dynamic import stays lazy until runtime invokes getContext/invoke
  assert.equal(loadCalls, 0);

  const result = await loadRuntimeDashboard({
    bridge,
    getDemoDataSource: () => {
      demoCalls += 1;
      return demoService;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(loadCalls, 1);
  assert.equal(contextCalls, 1);
  assert.equal(invokeCalls, 1);
  assert.equal(demoCalls, 0);
  if (result.ok) {
    assert.equal(result.runtimeMode, 'jira');
    assert.equal(result.projectKey, 'ENG');
    assert.equal(result.bundle.tasks[0].key, 'ENG-1');
  }

  // Client-side read-only allowlist rejects write/unknown resolver keys before calling bridge.invoke
  await assert.rejects(
    () => bridge.invoke('createIssue', { projectKey: 'ENG' }),
    /read-only/i
  );
  assert.equal(invokeCalls, 1);
});

test('withBridgeTimeout and iframe getContext/invoke time out cleanly without Demo fallback', async () => {
  await assert.rejects(
    () =>
      withBridgeTimeout(
        new Promise(() => {
          // Never settles
        }),
        40,
        'Test bridge op'
      ),
    /timed out after 40ms/
  );

  let demoCalls = 0;
  const hangingBridge = createInitialForgeBridge({
    isIframe: true,
    timeoutMs: 40,
    loadModule: async () => ({
      view: {
        getContext: () =>
          new Promise(() => {
            // Simulates hung Forge handshake
          }),
      },
      invoke: async () => ({ ok: true, data: makeValidPayload('ENG') }),
    }),
  });

  assert.ok(hangingBridge !== null);
  const result = await loadRuntimeDashboard({
    bridge: hangingBridge,
    getDemoDataSource: () => {
      demoCalls += 1;
      return demoService;
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.runtimeMode, 'jira-error');
  assert.equal('bundle' in result, false);
  assert.equal(demoCalls, 0);
});

test('bridge import failure, missing exports, and later bridge errors fail closed with Retry support', async () => {
  let demoCalls = 0;
  let attempt = 0;

  const flakyBridge = createInitialForgeBridge({
    isIframe: true,
    timeoutMs: 250,
    loadModule: async (): Promise<ForgeBridgeModuleLike> => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('SECRET_CHUNK_ERROR');
      }
      if (attempt === 2) {
        // Missing view.getContext
        return { invoke: async () => ({}) };
      }
      return {
        view: {
          getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
        },
        invoke: async () => ({ ok: true, data: makeValidPayload('ENG') }),
      };
    },
  });

  assert.ok(flakyBridge !== null);
  const getDemo = () => {
    demoCalls += 1;
    return demoService;
  };

  // Attempt 1: dynamic import error -> jira-error, sanitized message, zero Demo fallback
  const fail1 = await loadRuntimeDashboard({ bridge: flakyBridge, getDemoDataSource: getDemo });
  assert.equal(fail1.ok, false);
  assert.equal(fail1.runtimeMode, 'jira-error');
  if (!fail1.ok) {
    assert.equal(fail1.message.includes('SECRET_CHUNK_ERROR'), false);
  }

  // Attempt 2: malformed bridge module -> jira-error, zero Demo fallback
  const fail2 = await loadRuntimeDashboard({ bridge: flakyBridge, getDemoDataSource: getDemo });
  assert.equal(fail2.ok, false);
  assert.equal(fail2.runtimeMode, 'jira-error');

  // Attempt 3: Retry succeeds once module loads properly
  const ok3 = await loadRuntimeDashboard({ bridge: flakyBridge, getDemoDataSource: getDemo });
  assert.equal(ok3.ok, true);
  if (ok3.ok) {
    assert.equal(ok3.runtimeMode, 'jira');
    assert.equal(ok3.projectKey, 'ENG');
  }
  assert.equal(demoCalls, 0);
});
