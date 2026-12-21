/**
 * TaskPilot AI — Shared Runtime State & Isolation Helpers (runtimeState.ts)
 * ----------------------------------------------------------------------------
 * Centralizes Jira vs. Demo runtime transitions used by `App.tsx` so the exact
 * production loading, refresh, Attention Radar, assistant lookup, and
 * mode-switch guards can be verified directly in automated Node tests without
 * relying on mocked React state.
 */

import type {
  ActivityItem,
  AIInsight,
  AttentionSignal,
  DataSourceMode,
  IntegrationStatus,
  PaginationState,
  SavedReport,
  SprintVelocityPoint,
  TaskItem,
  TeamMember,
  WorkspaceSettings,
} from '../types/index.ts';
import type { TaskPilotDataSource } from './dataSource.ts';
import type { ForgeBridgeAdapter } from './forgeBridge.ts';
import {
  getDataSource,
  resolveRuntimeDataSource,
  type RuntimeDataSourceResolution,
} from './serviceFactory.ts';

export type RuntimeMode = 'demo' | 'jira' | 'jira-error';
export type LoadStatus = 'loading' | 'ready' | 'error';

export interface LoadedDashboardBundle {
  readonly status: IntegrationStatus;
  readonly initialSettings: WorkspaceSettings;
  readonly tasks: TaskItem[];
  readonly teamMembers: TeamMember[];
  readonly velocity: SprintVelocityPoint[];
  readonly activity: ActivityItem[];
  readonly insights: AIInsight[];
  readonly attentionSignals: AttentionSignal[];
  readonly reports: SavedReport[];
  readonly promptSuggestions: string[];
  readonly paginationState: PaginationState | null;
}

export type RuntimeLoadResult =
  | {
      readonly ok: true;
      readonly runtimeMode: 'demo' | 'jira';
      readonly uiMode: DataSourceMode | null;
      readonly projectKey: string | null;
      readonly dataSource: TaskPilotDataSource;
      readonly bundle: LoadedDashboardBundle;
    }
  | {
      readonly ok: false;
      readonly runtimeMode: 'demo' | 'jira-error';
      readonly uiMode: DataSourceMode | null;
      readonly message: string;
    };

export interface LoadRuntimeDashboardOptions {
  readonly bridge: ForgeBridgeAdapter | null;
  readonly resolveRuntime?: (
    bridge?: ForgeBridgeAdapter | null
  ) => Promise<RuntimeDataSourceResolution>;
  readonly getDemoDataSource?: () => TaskPilotDataSource;
}

/**
 * Only standalone Demo Mode sessions may toggle between Demo Mode and the
 * disconnected Jira preview screen. Live Jira or Jira-error sessions must
 * never switch into Demo Mode while Jira runtime state is active.
 */
export function canSwitchWorkspaceMode(
  runtimeMode: RuntimeMode,
  bridgeInjected: boolean
): boolean {
  return runtimeMode === 'demo' && !bridgeInjected;
}

/**
 * Only standalone Demo Mode recomputes Attention Radar locally in response to
 * in-memory task edits. Live Jira sessions compute Attention Radar strictly
 * from the active Jira data source during load/refresh.
 */
export function shouldRunDemoAttentionRadar(
  loadStatus: LoadStatus,
  runtimeMode: RuntimeMode,
  uiMode: DataSourceMode
): boolean {
  return loadStatus === 'ready' && runtimeMode === 'demo' && uiMode === 'demo';
}

/**
 * Resolves the data source for AI Assistant queries without ever falling back
 * to Demo Mode when a Jira runtime or injected bridge is active.
 */
export function resolveAssistantDataSource(
  runtimeMode: RuntimeMode,
  bridgeInjected: boolean,
  activeDataSource: TaskPilotDataSource | null,
  getDemoDataSource: () => TaskPilotDataSource = getDataSource
): TaskPilotDataSource {
  if (activeDataSource !== null) {
    return activeDataSource;
  }
  if (runtimeMode !== 'demo' || bridgeInjected) {
    throw new Error('Jira data source is unavailable. Please reload or retry.');
  }
  return getDemoDataSource();
}

/**
 * Executes initial or refresh loading with strict Jira/Demo isolation.
 * - When `bridge !== null`, NEVER calls `getDemoDataSource()` under any error
 *   or unexpected resolution branch.
 * - When `bridge === null`, preserves standalone Demo Mode exactly.
 */
export async function loadRuntimeDashboard(
  options: LoadRuntimeDashboardOptions
): Promise<RuntimeLoadResult> {
  const {
    bridge,
    resolveRuntime = resolveRuntimeDataSource,
    getDemoDataSource = getDataSource,
  } = options;

  try {
    let dataSource: TaskPilotDataSource;
    let runtimeMode: 'demo' | 'jira';
    let uiMode: DataSourceMode | null;
    let projectKey: string | null;

    if (bridge !== null) {
      const resolved = await resolveRuntime(bridge);
      if (resolved.mode === 'jira-error') {
        return {
          ok: false,
          runtimeMode: 'jira-error',
          uiMode: 'jira',
          message: resolved.message,
        };
      }
      if (resolved.mode !== 'jira') {
        return {
          ok: false,
          runtimeMode: 'jira-error',
          uiMode: 'jira',
          message: 'Jira runtime could not be initialized safely. Demo Mode fallback is disabled.',
        };
      }
      dataSource = resolved.dataSource;
      runtimeMode = 'jira';
      uiMode = 'jira';
      projectKey = resolved.projectKey;
    } else {
      dataSource = getDemoDataSource();
      runtimeMode = 'demo';
      uiMode = null;
      projectKey = null;
    }

    const [
      initialSettings,
      tasks,
      teamMembers,
      velocity,
      activity,
      insights,
      reports,
      promptSuggestions,
    ] = await Promise.all([
      dataSource.getInitialSettings(),
      dataSource.getTasks(),
      dataSource.getTeamMembers(),
      dataSource.getVelocity(),
      dataSource.getActivity(),
      dataSource.getAIInsights(),
      dataSource.getReports(),
      dataSource.getPromptSuggestions(),
    ]);

    // Read integration status and pagination AFTER data loading settles so
    // `lastSyncedAt`, `syncState`, and `paginationState` reflect the completed response.
    const [status, paginationState, attentionSignals] = await Promise.all([
      dataSource.getIntegrationStatus(),
      dataSource.getPaginationState
        ? dataSource.getPaginationState()
        : Promise.resolve(null),
      dataSource.getAttentionSignals(tasks, teamMembers),
    ]);

    return {
      ok: true,
      runtimeMode,
      uiMode,
      projectKey,
      dataSource,
      bundle: {
        status,
        initialSettings,
        tasks,
        teamMembers,
        velocity,
        activity,
        insights,
        attentionSignals,
        reports,
        promptSuggestions,
        paginationState,
      },
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'An unexpected error occurred while loading data.';
    if (bridge !== null) {
      return {
        ok: false,
        runtimeMode: 'jira-error',
        uiMode: 'jira',
        message,
      };
    }
    return {
      ok: false,
      runtimeMode: 'demo',
      uiMode: null,
      message,
    };
  }
}
