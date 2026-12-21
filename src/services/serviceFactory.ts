/**
 * TaskPilot AI — Central Service Factory (serviceFactory.ts)
 * ----------------------------------------------------------------------------
 * Single entry point for choosing which TaskPilotDataSource implementation
 * the app uses. UI pages never import mockData.ts or demoService.ts directly.
 *
 * Currently, Demo Mode is the ONLY active data source. Future Jira integration
 * stays cleanly separated inside src/services/jiraService.ts until connected.
 */

import type { DataSourceMode, IntegrationStatus } from '../types/index.ts';
import type { TaskPilotDataSource } from './dataSource.ts';
import { DEMO_INTEGRATION_STATUS, demoService } from './demoService.ts';
import {
  resolveForgeRuntime,
  type ForgeBridgeAdapter,
  type ForgeContextErrorCode,
  type ResolveForgeRuntimeOptions,
} from './forgeBridge.ts';
import { isJiraConnected, JIRA_INTEGRATION_PLACEHOLDER } from './jiraService.ts';

export type RuntimeDataSourceResolution =
  | { readonly mode: 'demo'; readonly dataSource: TaskPilotDataSource }
  | {
      readonly mode: 'jira';
      readonly projectKey: string;
      readonly dataSource: TaskPilotDataSource;
    }
  | {
      readonly mode: 'jira-error';
      readonly code: ForgeContextErrorCode;
      readonly message: string;
    };

export function getActiveDataSourceMode(): DataSourceMode {
  // Always returns 'demo' until a real Forge Jira backend is implemented & connected.
  return isJiraConnected() ? 'jira' : 'demo';
}

export function getDataSource(): TaskPilotDataSource {
  // Central switch point for future Jira integration.
  // Demo Mode remains the only active implementation in Phase 3 Step 4.
  return demoService;
}

/**
 * Returns the honest integration status metadata for a selected UI mode.
 * Never reports Jira as connected while isJiraConnected() is false.
 */
export function getIntegrationStatusForMode(mode: DataSourceMode): IntegrationStatus {
  if (mode === 'jira') {
    return { ...JIRA_INTEGRATION_PLACEHOLDER };
  }
  return { ...DEMO_INTEGRATION_STATUS };
}

/**
 * Resolves the runtime data source without breaking standalone Demo Mode.
 * - Outside Forge (no bridge passed): returns Demo Mode (`demoService`).
 * - Inside Forge with valid project context: returns read-only Jira adapter.
 * - Inside Forge with invalid/failing context: returns honest `jira-error`
 *   (never silently substitutes Demo sample data).
 */
export async function resolveRuntimeDataSource(
  bridge?: ForgeBridgeAdapter | null,
  options?: ResolveForgeRuntimeOptions
): Promise<RuntimeDataSourceResolution> {
  const resolved = await resolveForgeRuntime(bridge, options);
  if (resolved.mode === 'standalone') {
    return { mode: 'demo', dataSource: demoService };
  }
  return resolved;
}
