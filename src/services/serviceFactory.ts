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
import { isJiraConnected, JIRA_INTEGRATION_PLACEHOLDER } from './jiraService.ts';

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
