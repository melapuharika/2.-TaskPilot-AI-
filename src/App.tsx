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

type LoadStatus = 'loading' | 'ready' | 'error';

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

export const App: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [uiMode, setUiMode] = useState<DataSourceMode>(() => getActiveDataSourceMode());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
      const dataSource = getDataSource();
      const [
        statusData,
        initialSettingsData,
        tasksData,
        teamData,
        velocityData,
        activityData,
        insightsData,
        reportsData,
        promptsData,
      ] = await Promise.all([
        dataSource.getIntegrationStatus(),
        dataSource.getInitialSettings(),
        dataSource.getTasks(),
        dataSource.getTeamMembers(),
        dataSource.getVelocity(),
        dataSource.getActivity(),
        dataSource.getAIInsights(),
        dataSource.getReports(),
        dataSource.getPromptSuggestions(),
      ]);

      const signalsData = await dataSource.getAttentionSignals(tasksData, teamData);

      if (!isMountedRef.current || requestIdRef.current !== requestId) {
        return;
      }

      setDemoIntegrationStatus(statusData);
      setTasks(tasksData);
      setTeamMembers(teamData);
      setVelocity(velocityData);
      setActivity(activityData);
      setInsights(insightsData);
      setAttentionSignals(signalsData);
      setReports(reportsData);
      setPromptSuggestions(promptsData);

      // Apply initial settings once so refreshing data never wipes user theme/profile edits.
      if (!settingsInitializedRef.current) {
        settingsInitializedRef.current = true;
        setSettings(initialSettingsData);
      }

      setLoadStatus('ready');
    } catch (err) {
      if (!isMountedRef.current || requestIdRef.current !== requestId) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while loading data.';
      setLoadError(message);
      if (mode === 'initial') {
        setLoadStatus('error');
      }
    } finally {
      if (isMountedRef.current && requestIdRef.current === requestId) {
        setIsRefreshing(false);
      }
    }
  }, []);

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
    if (loadStatus !== 'ready' || uiMode !== 'demo') return;

    const radarRequestId = radarRequestIdRef.current + 1;
    radarRequestIdRef.current = radarRequestId;

    void getDataSource()
      .getAttentionSignals(tasks, teamMembers)
      .then((signals) => {
        if (!isMountedRef.current || radarRequestIdRef.current !== radarRequestId) return;
        setAttentionSignals(signals);
      })
      .catch(() => {
        if (!isMountedRef.current || radarRequestIdRef.current !== radarRequestId) return;
        setAttentionSignals([]);
      });
  }, [loadStatus, uiMode, tasks, teamMembers]);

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

  const handleRefresh = () => {
    if (uiMode === 'jira') return;
    void loadDashboardData(loadStatus === 'ready' ? 'refresh' : 'initial');
  };

  const handleUpdateTaskStatus = (taskId: string, newStatus: TaskStatus) => {
    if (uiMode !== 'demo') return;
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, status: newStatus } : task))
    );
  };

  const handleAddTask = (newTask: Omit<TaskItem, 'id' | 'key'>) => {
    if (uiMode !== 'demo') return;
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
      const dataSource = getDataSource();
      return dataSource.generateAssistantReply(prompt, tasks, teamMembers);
    },
    [tasks, teamMembers]
  );

  const handleAddChatMessage = useCallback((message: ChatMessage) => {
    setChatMessages((prev) => [...prev, message]);
  }, []);

  const handleResetChat = useCallback(() => {
    setChatMessages([WELCOME_MESSAGE]);
  }, []);

  const openTasksCount = tasks.filter((t) => t.status !== 'done').length;

  const displayedIntegrationStatus: IntegrationStatus =
    uiMode === 'jira'
      ? getIntegrationStatusForMode('jira')
      : demoIntegrationStatus ?? getIntegrationStatusForMode('demo');

  return (
    <div className="app-shell">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        openTasksCount={openTasksCount}
        uiMode={uiMode}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <TopBar
          activeSection={activeSection}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing || (uiMode === 'demo' && loadStatus === 'loading')}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          userName={settings.userName}
          userRole={uiMode === 'jira' ? 'Read-Only Preview' : settings.userRole}
          uiMode={uiMode}
          integrationStatus={displayedIntegrationStatus}
        />

        <main className="page-content">
          {uiMode === 'jira' && activeSection !== 'settings' && (
            <JiraNotConnectedState
              sectionName={SECTION_LABELS[activeSection]}
              onSwitchToDemo={() => setUiMode('demo')}
              onOpenSettings={() => setActiveSection('settings')}
            />
          )}

          {uiMode === 'jira' && activeSection === 'settings' && (
            <SettingsPage
              settings={settings}
              uiMode={uiMode}
              onSwitchUiMode={setUiMode}
              integrationStatus={displayedIntegrationStatus}
              onUpdateSettings={setSettings}
            />
          )}

          {uiMode === 'demo' && loadStatus === 'loading' && <LoadingState />}

          {uiMode === 'demo' && loadStatus === 'error' && (
            <ErrorState
              message={loadError ?? 'Could not load data from the active workspace source.'}
              onRetry={() => void loadDashboardData('initial')}
            />
          )}

          {uiMode === 'demo' && loadStatus === 'ready' && (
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
                  readOnly={uiMode !== 'demo'}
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
                  onSwitchUiMode={setUiMode}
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
