/**
 * App.tsx
 * Root component managing navigation across the 6 dashboard sections,
 * asynchronous data loading via serviceFactory (with loading, error, retry,
 * refresh, and stale-response protection), live Attention Radar updates,
 * Demo Mode vs Read-Only Jira Mode (not connected) UI separation, local Demo
 * Mode task edits, preserved AI chat history, theme switching, and mobile menu.
 *
 * Notice: App.tsx never imports mockData.ts or demoService.ts directly.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState, JiraNotConnectedState, LoadingState } from './components/AsyncState';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { MyTasksPage } from './pages/MyTasksPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TeamInsightsPage } from './pages/TeamInsightsPage';
import {
  getActiveDataSourceMode,
  getDataSource,
  getIntegrationStatusForMode,
} from './services/serviceFactory';
import type { TaskPilotDataSource } from './services/dataSource';
import type { ForgeBridgeAdapter } from './services/forgeBridge';
import {
  canSwitchWorkspaceMode,
  loadRuntimeDashboard,
  resolveAssistantDataSource,
  shouldRunDemoAttentionRadar,
  type LoadStatus,
  type RuntimeMode,
} from './services/runtimeState';
import { getNextDemoTaskKey } from './utils/taskKey';
import type {
  ActivityItem,
  AIInsight,
  AssistantReply,
  AttentionSignal,
  ChatMessage,
  DataSourceMode,
  IntegrationStatus,
  NavSection,
  SavedReport,
  SprintVelocityPoint,
  TaskItem,
  TaskStatus,
  TeamMember,
  WorkspaceSettings,
} from './types';

const DEFAULT_SHELL_SETTINGS: WorkspaceSettings = {
  workspaceName: 'TaskPilot Workspace',
  userName: 'Workspace User',
  userRole: 'Demo Mode',
  theme: 'light',
  notifications: {
    dailyDigest: true,
    riskAlerts: true,
    workloadWarnings: true,
    sprintSummary: false,
  },
};

const WELCOME_MESSAGE: ChatMessage = {
  id: 'msg-welcome',
  sender: 'assistant',
  text:
    'Hi! I am the TaskPilot AI Assistant (Demo Mode).\n\n' +
    'I analyze your current sample tasks and team workload locally in the browser — no paid AI APIs or Jira connections are active.\n\n' +
    'Click any quick prompt on the right or ask a question below!',
  timestamp: 'Just now',
};

const SECTION_LABELS: Record<Exclude<NavSection, 'settings'>, string> = {
  overview: 'Overview',
  'my-tasks': 'My Tasks',
  'team-insights': 'Team Insights',
  'ai-assistant': 'AI Assistant',
  reports: 'Reports',
};

export interface AppProps {
  /**
   * Optional injected Forge bridge for future `jira:projectPage` runtime hosting.
   * When omitted (default standalone mode), Demo Mode behaves identically.
   */
  bridge?: ForgeBridgeAdapter | null;
}

export const App: React.FC<AppProps> = ({ bridge = null }) => {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [uiMode, setUiMode] = useState<DataSourceMode>(() => getActiveDataSourceMode());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>('demo');
  const [liveJiraProjectKey, setLiveJiraProjectKey] = useState<string | null>(null);
  const activeDataSourceRef = useRef<TaskPilotDataSource | null>(null);

  // Async load lifecycle state
  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dashboard data obtained strictly through serviceFactory -> active data source
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [velocity, setVelocity] = useState<SprintVelocityPoint[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [attentionSignals, setAttentionSignals] = useState<AttentionSignal[]>([]);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [promptSuggestions, setPromptSuggestions] = useState<string[]>([]);
  const [demoIntegrationStatus, setDemoIntegrationStatus] = useState<IntegrationStatus | null>(null);

  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SHELL_SETTINGS);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);

  // Guards against outdated async responses overwriting newer state or unmounted component
  const requestIdRef = useRef(0);
  const radarRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const settingsInitializedRef = useRef(false);

  const loadDashboardData = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (mode === 'initial') {
      setLoadStatus('loading');
      setLoadError(null);
    } else {
      setIsRefreshing(true);
      setLoadError(null);
    }

    try {
      const result = await loadRuntimeDashboard({ bridge });
      if (!isMountedRef.current || requestIdRef.current !== requestId) {
        return;
      }

      if (!result.ok) {
        if (result.runtimeMode === 'jira-error') {
          // Clear any previously loaded Jira data so stale data never lingers on error.
          activeDataSourceRef.current = null;
          setLiveJiraProjectKey(null);
          setDemoIntegrationStatus(null);
          setTasks([]);
          setTeamMembers([]);
          setVelocity([]);
          setActivity([]);
          setInsights([]);
          setAttentionSignals([]);
          setReports([]);
          setPromptSuggestions([]);
          setRuntimeMode('jira-error');
          setUiMode('jira');
          setLoadError(result.message);
          setLoadStatus('error');
          return;
        }
        setLoadError(result.message);
        if (mode === 'initial') {
          setLoadStatus('error');
        }
        return;
      }

      activeDataSourceRef.current = result.dataSource;
      setLiveJiraProjectKey(result.projectKey);
      setRuntimeMode(result.runtimeMode);
      if (result.uiMode !== null) {
        setUiMode(result.uiMode);
      }

      const { bundle } = result;
      setDemoIntegrationStatus(bundle.status);
      setTasks(bundle.tasks);
      setTeamMembers(bundle.teamMembers);
      setVelocity(bundle.velocity);
      setActivity(bundle.activity);
      setInsights(bundle.insights);
      setAttentionSignals(bundle.attentionSignals);
      setReports(bundle.reports);
      setPromptSuggestions(bundle.promptSuggestions);

      // Apply initial settings once so refreshing data never wipes user theme/profile edits.
      if (!settingsInitializedRef.current) {
        settingsInitializedRef.current = true;
        setSettings(bundle.initialSettings);
      }

      setLoadStatus('ready');
    } finally {
      if (isMountedRef.current && requestIdRef.current === requestId) {
        setIsRefreshing(false);
      }
    }
  }, [bridge]);

  useEffect(() => {
    isMountedRef.current = true;
    void loadDashboardData('initial');
    return () => {
      isMountedRef.current = false;
      requestIdRef.current += 1;
      radarRequestIdRef.current += 1;
    };
  }, [loadDashboardData]);

  // Recompute advisory Team Attention Radar signals asynchronously when Demo tasks change.
  useEffect(() => {
    if (!shouldRunDemoAttentionRadar(loadStatus, runtimeMode, uiMode)) return;

    const radarRequestId = radarRequestIdRef.current + 1;
    radarRequestIdRef.current = radarRequestId;

    const dataSource = activeDataSourceRef.current ?? getDataSource();
    void dataSource
      .getAttentionSignals(tasks, teamMembers)
      .then((signals) => {
        if (!isMountedRef.current || radarRequestIdRef.current !== radarRequestId) return;
        setAttentionSignals(signals);
      })
      .catch(() => {
        if (!isMountedRef.current || radarRequestIdRef.current !== radarRequestId) return;
        setAttentionSignals([]);
      });
  }, [loadStatus, runtimeMode, uiMode, tasks, teamMembers]);

  // Apply light/dark theme attribute to <html> so CSS tokens switch globally.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const handleToggleTheme = () => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  };

  const handleSwitchUiMode = useCallback(
    (nextMode: DataSourceMode) => {
      if (!canSwitchWorkspaceMode(runtimeMode, bridge !== null)) {
        return;
      }
      setUiMode(nextMode);
    },
    [bridge, runtimeMode]
  );

  const handleRefresh = () => {
    if (runtimeMode === 'demo' && uiMode === 'jira') return;
    void loadDashboardData(loadStatus === 'ready' ? 'refresh' : 'initial');
  };

  const handleUpdateTaskStatus = (taskId: string, newStatus: TaskStatus) => {
    if (runtimeMode !== 'demo' || uiMode !== 'demo') return;
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, status: newStatus } : task))
    );
  };

  const handleAddTask = (newTask: Omit<TaskItem, 'id' | 'key'>) => {
    if (runtimeMode !== 'demo' || uiMode !== 'demo') return;
    setTasks((prev) => {
      const nextKey = getNextDemoTaskKey(prev);
      const uniqueSuffix =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${nextKey.toLowerCase()}-${Date.now()}`;
      const created: TaskItem = {
        ...newTask,
        id: `task-${uniqueSuffix}`,
        key: nextKey,
      };
      return [created, ...prev];
    });
  };

  const handleAskAssistant = useCallback(
    async (prompt: string): Promise<AssistantReply> => {
      const dataSource = resolveAssistantDataSource(
        runtimeMode,
        bridge !== null,
        activeDataSourceRef.current,
        getDataSource
      );
      return dataSource.generateAssistantReply(prompt, tasks, teamMembers);
    },
    [bridge, runtimeMode, tasks, teamMembers]
  );

  const handleAddChatMessage = useCallback((message: ChatMessage) => {
    setChatMessages((prev) => [...prev, message]);
  }, []);

  const handleResetChat = useCallback(() => {
    setChatMessages([WELCOME_MESSAGE]);
  }, []);

  const openTasksCount = tasks.filter((t) => t.status !== 'done').length;

  const isLiveJiraSession = runtimeMode === 'jira';
  const isJiraErrorSession = runtimeMode === 'jira-error';
  const isDisconnectedJiraPreview = runtimeMode === 'demo' && uiMode === 'jira';
  const canSwitchMode = canSwitchWorkspaceMode(runtimeMode, bridge !== null);

  const displayedIntegrationStatus: IntegrationStatus =
    isLiveJiraSession && demoIntegrationStatus
      ? demoIntegrationStatus
      : uiMode === 'jira'
      ? {
          ...getIntegrationStatusForMode('jira'),
          ...(liveJiraProjectKey ? { projectKey: liveJiraProjectKey } : {}),
        }
      : demoIntegrationStatus ?? getIntegrationStatusForMode('demo');

  return (
    <div className="app-shell">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        openTasksCount={openTasksCount}
        uiMode={uiMode}
        isLiveJira={isLiveJiraSession}
        isJiraError={isJiraErrorSession}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <TopBar
          activeSection={activeSection}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing || (!isDisconnectedJiraPreview && loadStatus === 'loading')}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          userName={settings.userName}
          userRole={
            isLiveJiraSession
              ? 'Read-Only Jira'
              : isJiraErrorSession
              ? 'Jira Unavailable'
              : uiMode === 'jira'
              ? 'Read-Only Preview'
              : settings.userRole
          }
          uiMode={uiMode}
          isLiveJira={isLiveJiraSession}
          isJiraError={isJiraErrorSession}
          integrationStatus={displayedIntegrationStatus}
        />

        <main className="page-content">
          {isJiraErrorSession && (
            <ErrorState
              title="Unable to load Jira project"
              message={loadError ?? 'Jira project context could not be loaded safely.'}
              onRetry={() => void loadDashboardData('initial')}
            />
          )}

          {isDisconnectedJiraPreview && activeSection !== 'settings' && (
            <JiraNotConnectedState
              sectionName={SECTION_LABELS[activeSection]}
              onSwitchToDemo={() => handleSwitchUiMode('demo')}
              onOpenSettings={() => setActiveSection('settings')}
            />
          )}

          {isDisconnectedJiraPreview && activeSection === 'settings' && (
            <SettingsPage
              settings={settings}
              uiMode={uiMode}
              onSwitchUiMode={handleSwitchUiMode}
              modeSwitchDisabled={!canSwitchMode}
              isLiveJira={isLiveJiraSession}
              isJiraError={isJiraErrorSession}
              integrationStatus={displayedIntegrationStatus}
              onUpdateSettings={setSettings}
            />
          )}

          {((runtimeMode === 'demo' && uiMode === 'demo') || runtimeMode === 'jira') &&
            loadStatus === 'loading' && <LoadingState />}

          {runtimeMode === 'demo' && uiMode === 'demo' && loadStatus === 'error' && (
            <ErrorState
              message={loadError ?? 'Could not load data from the active workspace source.'}
              onRetry={() => void loadDashboardData('initial')}
            />
          )}

          {((runtimeMode === 'demo' && uiMode === 'demo') || runtimeMode === 'jira') &&
            loadStatus === 'ready' && (
            <>
              {loadError && (
                <div className="demo-strip" role="alert">
                  <div>
                    <strong>Refresh failed:</strong> {loadError}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleRefresh}
                  >
                    Retry
                  </button>
                </div>
              )}

              {activeSection === 'overview' && (
                <OverviewPage
                  tasks={tasks}
                  teamMembers={teamMembers}
                  velocity={velocity}
                  activity={activity}
                  insights={insights}
                  attentionSignals={attentionSignals}
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'my-tasks' && (
                <MyTasksPage
                  tasks={tasks}
                  teamMembers={teamMembers}
                  onUpdateStatus={handleUpdateTaskStatus}
                  onAddTask={handleAddTask}
                  readOnly={runtimeMode !== 'demo' || uiMode !== 'demo'}
                />
              )}

              {activeSection === 'team-insights' && (
                <TeamInsightsPage
                  teamMembers={teamMembers}
                  tasks={tasks}
                  attentionSignals={attentionSignals}
                />
              )}

              {activeSection === 'ai-assistant' && (
                <AIAssistantPage
                  messages={chatMessages}
                  promptSuggestions={promptSuggestions}
                  onResetChat={handleResetChat}
                  onAddMessage={handleAddChatMessage}
                  onAskAssistant={handleAskAssistant}
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'reports' && (
                <ReportsPage tasks={tasks} velocity={velocity} reports={reports} />
              )}

              {activeSection === 'settings' && (
                <SettingsPage
                  settings={settings}
                  uiMode={uiMode}
                  onSwitchUiMode={handleSwitchUiMode}
                  modeSwitchDisabled={!canSwitchMode}
                  isLiveJira={isLiveJiraSession}
                  isJiraError={isJiraErrorSession}
                  integrationStatus={displayedIntegrationStatus}
                  onUpdateSettings={setSettings}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
