import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { demoService } from '../src/services/demoService.ts';
import type { ForgeBridgeAdapter } from '../src/services/forgeBridge.ts';
import {
  canSwitchWorkspaceMode,
  loadRuntimeDashboard,
  resolveAssistantDataSource,
  shouldRunDemoAttentionRadar,
} from '../src/services/runtimeState.ts';
import type { JiraDashboardPayload, WorkspaceSettings } from '../src/types/index.ts';

function makeJiraPayload(projectKey: string): JiraDashboardPayload {
  return {
    projectKey,
    tasks: [
      {
        id: '2001',
        key: `${projectKey}-1`,
        title: 'Live Jira read-only issue',
        description: 'Returned via mocked Forge bridge.',
        status: 'in-progress',
        priority: 'high',
        assigneeId: 'acct-jira-1',
        category: 'Backend',
        storyPoints: 5,
        dueDate: '2026-12-01',
        sprint: 'Sprint 4',
      },
    ],
    teamMembers: [
      {
        id: 'acct-jira-1',
        name: 'Kiran Patel',
        initials: 'KP',
        role: 'Jira Member',
        avatarColor: '#0891b2',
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
      fetchedAt: '2026-12-21T17:00:00.000Z',
      requestedLimit: 50,
    },
  };
}

const BASE_SETTINGS: WorkspaceSettings = {
  workspaceName: 'Test Workspace',
  userName: 'Test User',
  userRole: 'Demo Mode',
  theme: 'light',
  notifications: {
    dailyDigest: true,
    riskAlerts: true,
    workloadWarnings: true,
    sprintSummary: false,
  },
};

test('loadRuntimeDashboard loads live Jira data without touching Demo source and coalesces calls', async () => {
  let demoCalls = 0;
  let invokeCalls = 0;

  const bridge: ForgeBridgeAdapter = {
    getContext: async () => ({
      extension: { project: { key: 'ENG' } },
    }),
    invoke: async () => {
      invokeCalls += 1;
      return { ok: true, data: makeJiraPayload('ENG') };
    },
  };

  const result = await loadRuntimeDashboard({
    bridge,
    getDemoDataSource: () => {
      demoCalls += 1;
      return demoService;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(demoCalls, 0);
  assert.equal(invokeCalls, 1);
  if (result.ok) {
    assert.equal(result.runtimeMode, 'jira');
    assert.equal(result.uiMode, 'jira');
    assert.equal(result.projectKey, 'ENG');
    assert.equal(result.bundle.tasks[0].key, 'ENG-1');
    assert.equal(result.bundle.teamMembers[0].capacityHours, null);
    assert.equal(result.bundle.status.projectKey, 'ENG');
    assert.equal(result.bundle.velocity.length, 0);
    // Attention Radar ran on the loaded Jira tasks (dueDate 2026-12-01 is overdue vs 2026-12-21)
    assert.ok(result.bundle.attentionSignals.some((s) => s.taskKey === 'ENG-1'));
    assert.equal(shouldRunDemoAttentionRadar('ready', result.runtimeMode, 'jira'), false);
  }
});

test('loadRuntimeDashboard fails closed to jira-error on initial errors with zero Demo fallback', async () => {
  let demoCalls = 0;
  const getDemoDataSource = () => {
    demoCalls += 1;
    return demoService;
  };

  const cases: Array<{ label: string; bridge: ForgeBridgeAdapter; expectedHint?: string }> = [
    {
      label: 'missing project context',
      bridge: {
        getContext: async () => ({}),
        invoke: async () => ({ ok: true, data: makeJiraPayload('ENG') }),
      },
    },
    {
      label: 'resolver error envelope',
      bridge: {
        getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
        invoke: async () => ({
          ok: false,
          error: { code: 'FORBIDDEN', message: 'No access to this Jira project.', status: 403 },
        }),
      },
      expectedHint: 'No access to this Jira project.',
    },
    {
      label: 'thrown bridge exception',
      bridge: {
        getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
        invoke: async () => {
          throw new Error('SECRET_INTERNAL_STACK');
        },
      },
    },
  ];

  for (const item of cases) {
    const result = await loadRuntimeDashboard({ bridge: item.bridge, getDemoDataSource });
    assert.equal(result.ok, false, `Expected failure for ${item.label}`);
    assert.equal(result.runtimeMode, 'jira-error', `Expected jira-error for ${item.label}`);
    assert.equal(result.uiMode, 'jira');
    assert.equal('bundle' in result, false);
    if (!result.ok && item.expectedHint) {
      assert.equal(result.message, item.expectedHint);
    }
    if (!result.ok) {
      assert.equal(result.message.includes('SECRET_INTERNAL_STACK'), false);
    }
  }

  // Defensive: even if a custom resolveRuntime mistakenly returns mode: 'demo' while bridge !== null, fail closed
  const unexpectedDemoResult = await loadRuntimeDashboard({
    bridge: {
      getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
      invoke: async () => ({ ok: true, data: makeJiraPayload('ENG') }),
    },
    resolveRuntime: async () => ({ mode: 'demo', dataSource: demoService }),
    getDemoDataSource,
  });
  assert.equal(unexpectedDemoResult.ok, false);
  assert.equal(unexpectedDemoResult.runtimeMode, 'jira-error');
  assert.equal(demoCalls, 0);
});

test('refresh failure in live Jira session transitions to jira-error with zero Demo fallback', async () => {
  let demoCalls = 0;
  let callCount = 0;

  const bridge: ForgeBridgeAdapter = {
    getContext: async () => ({ extension: { project: { key: 'ENG' } } }),
    invoke: async () => {
      callCount += 1;
      if (callCount === 1) {
        return { ok: true, data: makeJiraPayload('ENG') };
      }
      return {
        ok: false,
        error: { code: 'RATE_LIMITED', message: 'Jira rate limit reached.', status: 429 },
      };
    },
  };

  const initial = await loadRuntimeDashboard({
    bridge,
    getDemoDataSource: () => {
      demoCalls += 1;
      return demoService;
    },
  });
  assert.equal(initial.ok, true);
  assert.equal(initial.runtimeMode, 'jira');

  const refresh = await loadRuntimeDashboard({
    bridge,
    getDemoDataSource: () => {
      demoCalls += 1;
      return demoService;
    },
  });
  assert.equal(refresh.ok, false);
  assert.equal(refresh.runtimeMode, 'jira-error');
  assert.equal(refresh.uiMode, 'jira');
  assert.equal('bundle' in refresh, false);
  if (!refresh.ok) {
    assert.equal(refresh.message, 'Jira rate limit reached.');
  }
  assert.equal(demoCalls, 0);
});

test('mode-switch protection, Attention Radar guard, and assistant lookup prevent Demo fallback', () => {
  // Only standalone Demo Mode (no injected bridge) may switch display modes
  assert.equal(canSwitchWorkspaceMode('demo', false), true);
  assert.equal(canSwitchWorkspaceMode('demo', true), false);
  assert.equal(canSwitchWorkspaceMode('jira', true), false);
  assert.equal(canSwitchWorkspaceMode('jira', false), false);
  assert.equal(canSwitchWorkspaceMode('jira-error', true), false);
  assert.equal(canSwitchWorkspaceMode('jira-error', false), false);

  // Only standalone ready Demo Mode runs reactive Demo Attention Radar
  assert.equal(shouldRunDemoAttentionRadar('ready', 'demo', 'demo'), true);
  assert.equal(shouldRunDemoAttentionRadar('loading', 'demo', 'demo'), false);
  assert.equal(shouldRunDemoAttentionRadar('ready', 'demo', 'jira'), false);
  assert.equal(shouldRunDemoAttentionRadar('ready', 'jira', 'jira'), false);
  assert.equal(shouldRunDemoAttentionRadar('ready', 'jira', 'demo'), false);
  assert.equal(shouldRunDemoAttentionRadar('ready', 'jira-error', 'jira'), false);

  // Assistant lookup throws instead of calling getDemoDataSource() in Jira/bridge mode
  let demoCalls = 0;
  const getDemo = () => {
    demoCalls += 1;
    return demoService;
  };

  assert.throws(() => resolveAssistantDataSource('jira', true, null, getDemo));
  assert.throws(() => resolveAssistantDataSource('jira-error', true, null, getDemo));
  assert.throws(() => resolveAssistantDataSource('demo', true, null, getDemo));
  assert.equal(demoCalls, 0);

  // Returns active source directly when available
  const sentinel = {} as typeof demoService;
  assert.equal(resolveAssistantDataSource('jira', true, sentinel, getDemo), sentinel);
  assert.equal(demoCalls, 0);

  // Standalone Demo Mode still uses getDemoDataSource()
  assert.equal(resolveAssistantDataSource('demo', false, null, getDemo), demoService);
  assert.equal(demoCalls, 1);
});

test('TopBar, Sidebar, and SettingsPage distinguish live Jira, error, disconnected preview, and Demo Mode', async () => {
  const server = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const topBarMod = await server.ssrLoadModule('/src/components/TopBar.tsx');
    const sidebarMod = await server.ssrLoadModule('/src/components/Sidebar.tsx');
    const settingsMod = await server.ssrLoadModule('/src/pages/SettingsPage.tsx');

    const TopBar = topBarMod.TopBar as React.ComponentType<Record<string, unknown>>;
    const Sidebar = sidebarMod.Sidebar as React.ComponentType<Record<string, unknown>>;
    const SettingsPage = settingsMod.SettingsPage as React.ComponentType<Record<string, unknown>>;

    const commonTopBar = {
      activeSection: 'settings',
      theme: 'light',
      onToggleTheme: () => undefined,
      onRefresh: () => undefined,
      isRefreshing: false,
      onOpenMobileMenu: () => undefined,
      userName: 'Test User',
      userRole: 'Read-Only Jira',
    };

    // 1. Live Jira Session
    const liveTopBar = renderToStaticMarkup(
      React.createElement(TopBar, {
        ...commonTopBar,
        uiMode: 'jira',
        isLiveJira: true,
        isJiraError: false,
        integrationStatus: {
          mode: 'jira',
          connected: false,
          label: 'Jira Mode – Not Connected (Offline Read-Only Adapter)',
          siteUrl: null,
          projectKey: 'ENG',
          lastSyncedAt: null,
        },
      })
    );
    assert.match(liveTopBar, /Jira Read-Only Session · ENG/);
    assert.match(liveTopBar, /aria-label="Refresh Jira project data"/);
    assert.doesNotMatch(liveTopBar, /disabled=""[^>]*aria-label="Refresh Jira project data"/);

    const liveSidebar = renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeSection: 'my-tasks',
        onSelectSection: () => undefined,
        openTasksCount: 4,
        uiMode: 'jira',
        isLiveJira: true,
        isJiraError: false,
        mobileOpen: false,
        onCloseMobile: () => undefined,
      })
    );
    assert.match(liveSidebar, /Jira Read-Only Session/);
    assert.match(liveSidebar, /nav-item-badge">4</);

    const liveSettings = renderToStaticMarkup(
      React.createElement(SettingsPage, {
        settings: BASE_SETTINGS,
        uiMode: 'jira',
        onSwitchUiMode: () => undefined,
        modeSwitchDisabled: true,
        isLiveJira: true,
        isJiraError: false,
        integrationStatus: {
          mode: 'jira',
          connected: false,
          label: 'Jira Mode – Not Connected (Offline Read-Only Adapter)',
          siteUrl: null,
          projectKey: 'ENG',
          lastSyncedAt: null,
        },
        onUpdateSettings: () => undefined,
      })
    );
    assert.match(liveSettings, /Mode switching is disabled during a Jira project session/);
    assert.match(liveSettings, /forgeBridge -&gt; jiraDataSource \(Read-Only\)/);
    assert.match(liveSettings, /disabled=""[^>]*>Demo Mode \(Sample Data\)</);

    // 2. Disconnected Jira Preview
    const previewTopBar = renderToStaticMarkup(
      React.createElement(TopBar, {
        ...commonTopBar,
        uiMode: 'jira',
        isLiveJira: false,
        isJiraError: false,
        integrationStatus: null,
      })
    );
    assert.match(previewTopBar, /Jira Mode – Not Connected \(Read-Only\)/);
    assert.match(previewTopBar, /disabled=""[^>]*aria-label="Refresh unavailable while Jira is not connected"/);

    const previewSettings = renderToStaticMarkup(
      React.createElement(SettingsPage, {
        settings: BASE_SETTINGS,
        uiMode: 'jira',
        onSwitchUiMode: () => undefined,
        modeSwitchDisabled: false,
        isLiveJira: false,
        isJiraError: false,
        integrationStatus: {
          mode: 'jira',
          connected: false,
          label: 'Not Connected (Future Phase)',
          siteUrl: null,
          projectKey: null,
          lastSyncedAt: null,
        },
        onUpdateSettings: () => undefined,
      })
    );
    assert.match(previewSettings, /jiraService \(Not Connected\)/);
    assert.doesNotMatch(previewSettings, /disabled=""[^>]*>Demo Mode \(Sample Data\)</);

    // 3. Jira Error Session
    const errorTopBar = renderToStaticMarkup(
      React.createElement(TopBar, {
        ...commonTopBar,
        uiMode: 'jira',
        isLiveJira: false,
        isJiraError: true,
        integrationStatus: null,
      })
    );
    assert.match(errorTopBar, /Jira Mode – Unavailable \(Error\)/);
    assert.match(errorTopBar, /aria-label="Retry loading Jira project data"/);

    const errorSidebar = renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeSection: 'overview',
        onSelectSection: () => undefined,
        openTasksCount: 0,
        uiMode: 'jira',
        isLiveJira: false,
        isJiraError: true,
        mobileOpen: false,
        onCloseMobile: () => undefined,
      })
    );
    assert.match(errorSidebar, /Jira Context Error/);

    // 4. Standalone Demo Mode unchanged
    const demoTopBar = renderToStaticMarkup(
      React.createElement(TopBar, {
        ...commonTopBar,
        uiMode: 'demo',
        isLiveJira: false,
        isJiraError: false,
        integrationStatus: null,
      })
    );
    assert.match(demoTopBar, /Demo Mode – Not Connected to Jira/);
  } finally {
    await server.close();
  }
});
