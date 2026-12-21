/**
 * TaskPilot AI — Offline Read-Only Jira DataSource Adapter (jiraDataSource.ts)
 * ----------------------------------------------------------------------------
 * Implements `TaskPilotDataSource` on top of the existing Forge-independent
 * `createJiraResolverClient(invoke)` contract from `src/services/jiraService.ts`.
 *
 * STRICT STATUS & GUARANTEES:
 * - OFFLINE & DISCONNECTED BY DEFAULT — NOT activated in serviceFactory.ts or App.tsx.
 * - `isJiraConnected()` remains `false`; `getIntegrationStatus().connected` is always `false`.
 * - ZERO @forge/* imports, ZERO fetch()/axios calls, ZERO API keys/tokens/credentials.
 * - ZERO write/create/update/delete methods (returned adapter object is frozen).
 * - ZERO fallback to Demo Mode sample data.
 * - Returns honest empty arrays for data not provided by the current Jira REST v3
 *   read-only contract (`velocity`, `activity`, `aiInsights`, `reports`).
 * - Preserves `null` for unavailable member metrics (`capacityHours`, `assignedHours`,
 *   `focusScore`) without inventing values.
 * - Reuses existing pure local rule-based engines (`attentionRadar`, `taskSummaryEngine`,
 *   `prioritySuggestionEngine`, `sprintInsightsEngine`, `standupReportEngine`).
 */

import { evaluateTeamAttention } from './attentionRadar.ts';
import { parseProjectKey } from '../utils/projectKey.ts';
import type { TaskPilotDataSource } from './dataSource.ts';
import {
  createJiraResolverClient,
  isJiraConnected,
  JIRA_INTEGRATION_PLACEHOLDER,
  type InvokeResolverFn,
} from './jiraService.ts';
import {
  formatPrioritySuggestionsBatchText,
  formatPrioritySuggestionText,
  suggestTaskPriorities,
  suggestTaskPriority,
} from './prioritySuggestionEngine.ts';
import {
  formatSprintInsightsText,
  generateSprintInsights,
} from './sprintInsightsEngine.ts';
import {
  formatDailyStandupReportText,
  generateDailyStandupReport,
} from './standupReportEngine.ts';
import {
  findTaskKeyInPrompt,
  formatTaskSummaryText,
  summarizeTask,
} from './taskSummaryEngine.ts';
import type {
  AssistantReply,
  IntegrationStatus,
  JiraDashboardPayload,
  TaskItem,
  TeamMember,
  WorkspaceSettings,
} from '../types/index.ts';

export interface JiraDataSourceOptions {
  /** Injected resolver invoke function (future `@forge/bridge` `invoke` or test mock). */
  invoke: InvokeResolverFn;
  /** Target Jira project key passed to the `getDashboardData` resolver. */
  projectKey: string;
  /** Optional pagination size (validated by backend resolver, 1–100). */
  limit?: number;
  /** Optional opaque continuation token from a previous page. */
  nextPageToken?: string;
}

const JIRA_READ_ONLY_PROMPTS: readonly string[] = Object.freeze([
  'Suggest task priorities',
  'Sprint insights and workload recommendations',
  'Generate daily standup and progress report',
]);

function cloneTask(task: TaskItem): TaskItem {
  return {
    ...task,
    ...(Array.isArray(task.blockerKeys) ? { blockerKeys: [...task.blockerKeys] } : {}),
    ...(Array.isArray(task.labels) ? { labels: [...task.labels] } : {}),
    ...(Array.isArray(task.components) ? { components: [...task.components] } : {}),
  };
}

function buildJiraAssistantReply(
  prompt: string,
  currentTasks: TaskItem[],
  team: TeamMember[],
  integrationStatus: IntegrationStatus
): AssistantReply {
  const q = prompt.toLowerCase();
  const hasPriorityIntent = /\bpriorit(?:y|ies|ize|ise)\b/.test(q);
  const requestedKey = findTaskKeyInPrompt(prompt);

  if (hasPriorityIntent && requestedKey) {
    const matchedTask = currentTasks.find(
      (task) => task.key.toUpperCase() === requestedKey
    );
    if (matchedTask) {
      return {
        text: formatPrioritySuggestionText(suggestTaskPriority(matchedTask)),
        suggestedSection: 'my-tasks',
      };
    }
    return {
      text: `[Local Rule-Based Priority Suggestion · Advisory Only]\n\nTask ${requestedKey} was not found in the loaded Jira issues.`,
      suggestedSection: 'my-tasks',
    };
  }

  if (hasPriorityIntent) {
    return {
      text: formatPrioritySuggestionsBatchText(suggestTaskPriorities(currentTasks)),
      suggestedSection: 'my-tasks',
    };
  }

  if (requestedKey) {
    const matchedTask = currentTasks.find(
      (task) => task.key.toUpperCase() === requestedKey
    );
    if (matchedTask) {
      return {
        text: formatTaskSummaryText(summarizeTask(matchedTask, team)),
        suggestedSection: 'my-tasks',
      };
    }
    return {
      text: `[Local Rule-Based Summary]\n\nTask ${requestedKey} was not found in the loaded Jira issues.`,
      suggestedSection: 'my-tasks',
    };
  }

  if (
    /\b(progress\s+report|standup\s+(?:and\s+progress\s+)?report|daily\s+progress\s+report|standup)\b/.test(
      q
    )
  ) {
    const report = generateDailyStandupReport(currentTasks, team, {
      integrationStatus,
    });
    return {
      text: formatDailyStandupReportText(report),
      suggestedSection: 'reports',
    };
  }

  if (
    /\b(sprint\s+insights?|workload\s+(?:insights?|recommendations?)|team\s+insights?|completion\s+patterns?|delayed\s+tasks?|improve\s+sprint)\b/.test(
      q
    )
  ) {
    return {
      text: formatSprintInsightsText(generateSprintInsights(currentTasks, team)),
      suggestedSection: 'overview',
    };
  }

  return {
    text:
      '[Local Rule-Based Assistant · Read-Only Jira Adapter]\n\n' +
      'This offline adapter analyzes only the loaded issues locally in the browser — no external AI APIs are connected and Jira is not live.\n\n' +
      'Try asking:\n' +
      '• "Summarize <ISSUE-KEY>"\n' +
      '• "Suggest task priorities"\n' +
      '• "Sprint insights and workload recommendations"\n' +
      '• "Generate daily standup and progress report"',
    suggestedSection: 'overview',
  };
}

/**
 * Creates a strictly read-only, disconnected-by-default `TaskPilotDataSource`
 * backed by `createJiraResolverClient(invoke)`.
 *
 * NOTE: Not activated in `serviceFactory.ts`. Keep `isJiraConnected()` false
 * until real Forge runtime wiring is explicitly approved.
 */
export function createJiraDataSource(options: JiraDataSourceOptions): TaskPilotDataSource {
  const client = createJiraResolverClient(options.invoke);
  const parsedProjectKey = parseProjectKey(options.projectKey);
  const safeProjectKey = parsedProjectKey.ok ? parsedProjectKey.value : null;

  let inFlightDashboard: Promise<JiraDashboardPayload> | null = null;
  let lastFetchedAt: string | null = null;

  const getIntegrationStatusSnapshot = (): IntegrationStatus => ({
    ...JIRA_INTEGRATION_PLACEHOLDER,
    // Strictly stays disconnected while `isJiraConnected()` is false.
    connected: isJiraConnected(),
    label: 'Jira Mode – Not Connected (Offline Read-Only Adapter)',
    projectKey: safeProjectKey,
    lastSyncedAt: lastFetchedAt,
  });

  /**
   * Coalesces concurrent calls (e.g. `Promise.all([getTasks(), getTeamMembers()])`)
   * into a single resolver invocation while allowing subsequent calls to re-fetch.
   */
  const fetchDashboard = (): Promise<JiraDashboardPayload> => {
    if (!inFlightDashboard) {
      inFlightDashboard = client
        .getDashboardData({
          projectKey: options.projectKey,
          limit: options.limit,
          nextPageToken: options.nextPageToken,
        })
        .then((payload) => {
          lastFetchedAt = payload.meta.fetchedAt;
          return payload;
        })
        .finally(() => {
          inFlightDashboard = null;
        });
    }
    return inFlightDashboard;
  };

  const adapter: TaskPilotDataSource = {
    getIntegrationStatus: () => Promise.resolve(getIntegrationStatusSnapshot()),

    getInitialSettings: (): Promise<WorkspaceSettings> =>
      Promise.resolve({
        workspaceName: safeProjectKey
          ? `Jira Project ${safeProjectKey} (Read-Only)`
          : 'Jira Workspace (Read-Only)',
        userName: 'Jira User',
        userRole: 'Read-Only Preview',
        theme: 'light',
        notifications: {
          dailyDigest: false,
          riskAlerts: false,
          workloadWarnings: false,
          sprintSummary: false,
        },
      }),

    getTasks: async (): Promise<TaskItem[]> => {
      const payload = await fetchDashboard();
      return payload.tasks.map(cloneTask);
    },

    getTeamMembers: async (): Promise<TeamMember[]> => {
      const payload = await fetchDashboard();
      return payload.teamMembers.map((member) => ({
        ...member,
        // Never invent unavailable capacity, workload, or focus values.
        capacityHours: null,
        assignedHours: null,
        focusScore: null,
      }));
    },

    // Current Jira REST API v3 read-only contract does not provide these datasets.
    getVelocity: () => Promise.resolve([]),
    getActivity: () => Promise.resolve([]),
    getAIInsights: () => Promise.resolve([]),
    getReports: () => Promise.resolve([]),

    getPromptSuggestions: () => Promise.resolve([...JIRA_READ_ONLY_PROMPTS]),

    getAttentionSignals: (currentTasks, team, referenceDate = new Date()) =>
      Promise.resolve(evaluateTeamAttention(currentTasks, team, { referenceDate })),

    generateAssistantReply: (prompt, currentTasks, team) =>
      Promise.resolve(
        buildJiraAssistantReply(prompt, currentTasks, team, getIntegrationStatusSnapshot())
      ),
  };

  return Object.freeze(adapter);
}
