/**
 * TaskPilot AI — Async Data Source Contract (dataSource.ts)
 * ----------------------------------------------------------------------------
 * Defines the asynchronous contract between UI components and the data layer.
 * Every read method returns a Promise so real Jira Cloud / Forge resolver calls
 * can plug in later without rewriting pages or components.
 */

import type {
  ActivityItem,
  AIInsight,
  AssistantReply,
  AttentionSignal,
  IntegrationStatus,
  PaginationState,
  SavedReport,
  SprintVelocityPoint,
  TaskItem,
  TeamMember,
  WorkspaceSettings,
} from '../types';

export interface TaskPilotDataSource {
  getIntegrationStatus(): Promise<IntegrationStatus>;
  getInitialSettings(): Promise<WorkspaceSettings>;
  getTasks(): Promise<TaskItem[]>;
  getTeamMembers(): Promise<TeamMember[]>;
  getVelocity(): Promise<SprintVelocityPoint[]>;
  getActivity(): Promise<ActivityItem[]>;
  getAIInsights(): Promise<AIInsight[]>;
  getReports(): Promise<SavedReport[]>;
  getPromptSuggestions(): Promise<string[]>;
  getPaginationState?(): Promise<PaginationState | null>;
  getAttentionSignals(
    currentTasks: TaskItem[],
    team: TeamMember[],
    referenceDate?: Date | string
  ): Promise<AttentionSignal[]>;
  generateAssistantReply(
    prompt: string,
    currentTasks: TaskItem[],
    team: TeamMember[]
  ): Promise<AssistantReply>;
}
