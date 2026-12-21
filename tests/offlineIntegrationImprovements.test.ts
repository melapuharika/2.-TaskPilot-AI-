import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';
import type { ForgeBridgeAdapter } from '../src/services/forgeBridge.ts';
import { withBridgeTimeout } from '../src/services/forgeBridgeBootstrap.ts';
import {
  createJiraDataSource,
  getNextPageOptions,
} from '../src/services/jiraDataSource.ts';
import {
  createJiraResolverClient,
  JiraClientError,
} from '../src/services/jiraService.ts';
import { loadRuntimeDashboard } from '../src/services/runtimeState.ts';
import type { JiraDashboardPayload } from '../src/types/index.ts';

function makePayload(
  projectKey: string,
  overrides: Partial<JiraDashboardPayload> = {}
): JiraDashboardPayload {
  return {
    projectKey,
    tasks: [
      {
        id: '100',
        key: `${projectKey}-1`,
        title: 'Task one',
        description: 'Sample issue payload.',
        status: 'in-progress',
        priority: 'medium',
        assigneeId: null,
        category: 'Backend',
        storyPoints: 2,
        dueDate: null,
        sprint: 'Sprint 1',
      },
    ],
    teamMembers: [],
    attentionSignals: [],
    nextPageToken: null,
    truncated: false,
    discoveredFields: { storyPointsFieldId: null, flaggedFieldId: null },
    meta: {
      mode: 'jira',
      readOnly: true,
      fetchedAt: '2026-12-22T01:00:00.000Z',
      requestedLimit: 25,
    },
    ...overrides,
  };
}

test('loadRuntimeDashboard reads integration status and pagination AFTER data loading completes', async () => {
  const bridge: ForgeBridgeAdapter = {
    getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
    invoke: async () => ({
      ok: true,
      data: makePayload('ENG', {
        truncated: true,
        nextPageToken: 'page-2-token',
      }),
    }),
  };

  const result = await loadRuntimeDashboard({ bridge });
  assert.equal(result.ok, true);
  if (result.ok) {
    // Offline/default bridge keeps connected: false honestly, yet reflects completed sync metadata
    assert.equal(result.bundle.status.connected, false);
    assert.equal(result.bundle.status.syncState, 'synced');
    assert.equal(result.bundle.status.lastSyncedAt, '2026-12-22T01:00:00.000Z');
    assert.deepEqual(result.bundle.paginationState, {
      truncated: true,
      nextPageToken: 'page-2-token',
      requestedLimit: 25,
      loadedCount: 1,
    });
  }
});

test('jiraDataSource distinguishes disconnected, syncing, synced, error and clears verified state on failure', async () => {
  let shouldFail = false;
  let resolvePending: ((value: unknown) => void) | null = null;

  const ds = createJiraDataSource({
    projectKey: 'ENG',
    sourceKind: 'forge-live',
    invoke: async () => {
      if (shouldFail) {
        return {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Jira rate limit reached.', status: 429 },
        };
      }
      if (resolvePending) {
        return new Promise((resolve) => {
          resolvePending = resolve;
        });
      }
      return { ok: true, data: makePayload('ENG') };
    },
  });

  // 1. Before any fetch: disconnected, connected: false
  const initialStatus = await ds.getIntegrationStatus();
  assert.equal(initialStatus.connected, false);
  assert.equal(initialStatus.syncState, 'disconnected');
  assert.equal(initialStatus.lastSyncedAt, null);

  // 2. After a verified live response: connected: true, syncState: 'synced'
  await ds.getTasks();
  const syncedStatus = await ds.getIntegrationStatus();
  assert.equal(syncedStatus.connected, true);
  assert.equal(syncedStatus.syncState, 'synced');
  assert.equal(syncedStatus.lastSyncedAt, '2026-12-22T01:00:00.000Z');
  assert.equal(syncedStatus.label, 'Jira Read-Only – Connected');

  // 3. During an in-flight refresh: syncState is 'syncing'
  resolvePending = () => undefined;
  const pendingPromise = ds.getTasks();
  const syncingStatus = await ds.getIntegrationStatus();
  assert.equal(syncingStatus.syncState, 'syncing');
  assert.equal(syncingStatus.connected, false);
  resolvePending({ ok: true, data: makePayload('ENG') });
  await pendingPromise;
  resolvePending = null;

  // 4. Failed refresh clears verified connected status, timestamp, and pagination state
  shouldFail = true;
  await assert.rejects(() => ds.getTasks(), /rate limit/i);
  const errorStatus = await ds.getIntegrationStatus();
  assert.equal(errorStatus.connected, false);
  assert.equal(errorStatus.syncState, 'error');
  assert.equal(errorStatus.lastSyncedAt, null);
  assert.equal(await ds.getPaginationState!(), null);

  // 5. Default offline-mock sourceKind NEVER reports connected: true even after success
  const offlineDs = createJiraDataSource({
    projectKey: 'ENG',
    invoke: async () => ({ ok: true, data: makePayload('ENG') }),
  });
  await offlineDs.getTasks();
  const offlineStatus = await offlineDs.getIntegrationStatus();
  assert.equal(offlineStatus.connected, false);
  assert.equal(offlineStatus.syncState, 'synced');
  assert.equal(offlineStatus.label, 'Jira Mode – Not Connected (Offline Read-Only Adapter)');
});

test('jiraDataSource preserves pagination state and getNextPageOptions never fabricates tokens', async () => {
  let page = 1;
  const ds = createJiraDataSource({
    projectKey: 'ENG',
    limit: 25,
    invoke: async () => {
      if (page === 1) {
        return {
          ok: true,
          data: makePayload('ENG', {
            truncated: true,
            nextPageToken: '  opaque-token-2  ',
          }),
        };
      }
      return {
        ok: true,
        data: makePayload('ENG', {
          tasks: [],
          truncated: false,
          nextPageToken: null,
        }),
      };
    },
  });

  await ds.getTasks();
  const page1State = await ds.getPaginationState!();
  assert.ok(page1State !== null);
  assert.equal(Object.isFrozen(page1State), true);
  assert.equal(page1State.truncated, true);
  assert.equal(page1State.nextPageToken, 'opaque-token-2');
  assert.equal(page1State.requestedLimit, 25);
  assert.equal(page1State.loadedCount, 1);

  const baseOpts = {
    invoke: async () => ({}),
    projectKey: 'ENG',
    limit: 25,
  };
  const nextOpts = getNextPageOptions(baseOpts, page1State);
  assert.ok(nextOpts !== null);
  assert.equal(nextOpts.nextPageToken, 'opaque-token-2');
  assert.equal('nextPageToken' in baseOpts, false);

  // Last / empty page clears continuation
  page = 2;
  await ds.getTasks();
  const page2State = await ds.getPaginationState!();
  assert.deepEqual(page2State, {
    truncated: false,
    nextPageToken: null,
    requestedLimit: 25,
    loadedCount: 0,
  });
  assert.equal(getNextPageOptions(baseOpts, page2State), null);
  assert.equal(getNextPageOptions(baseOpts, null), null);
  assert.equal(
    getNextPageOptions(baseOpts, {
      truncated: true,
      nextPageToken: '   ',
      requestedLimit: 25,
      loadedCount: 1,
    }),
    null
  );
});

test('createJiraResolverClient maps BridgeTimeoutError cleanly without leaking internals', async () => {
  const timeoutClient = createJiraResolverClient(async () => {
    return withBridgeTimeout(
      new Promise(() => {
        // Never settles
      }),
      25,
      'SECRET_INTERNAL_BRIDGE_LABEL'
    );
  });

  await assert.rejects(
    () => timeoutClient.getDashboardData({ projectKey: 'ENG' }),
    (err: unknown) => {
      assert.ok(err instanceof JiraClientError);
      assert.equal(err.code, 'UPSTREAM_ERROR');
      assert.equal(err.message, 'Jira request timed out. Please try again.');
      assert.equal(err.message.includes('SECRET_INTERNAL_BRIDGE_LABEL'), false);
      return true;
    }
  );

  const networkClient = createJiraResolverClient(async () => {
    throw new Error('RAW_SOCKET_ERROR_TOKEN');
  });

  await assert.rejects(
    () => networkClient.getDashboardData({ projectKey: 'ENG' }),
    (err: unknown) => {
      assert.ok(err instanceof JiraClientError);
      assert.equal(err.code, 'UPSTREAM_ERROR');
      assert.equal(
        err.message,
        'Unable to reach the Jira resolver right now. Please try again.'
      );
      assert.equal(err.message.includes('RAW_SOCKET_ERROR_TOKEN'), false);
      return true;
    }
  );
});

test('Demo Mode status and loadRuntimeDashboard remain unchanged', async () => {
  const demoResult = await loadRuntimeDashboard({ bridge: null });
  assert.equal(demoResult.ok, true);
  if (demoResult.ok) {
    assert.equal(demoResult.runtimeMode, 'demo');
    assert.equal(demoResult.dataSource, demoService);
    assert.equal(demoResult.bundle.paginationState, null);
    assert.equal(demoResult.bundle.status.connected, false);
    assert.equal(demoResult.bundle.status.syncState, 'demo');
    assert.equal(demoResult.bundle.tasks.length, 10);
  }
});
