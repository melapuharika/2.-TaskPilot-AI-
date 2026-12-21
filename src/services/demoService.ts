/**
 * TaskPilot AI — Demo Data Service (demoService.ts)
 * ----------------------------------------------------------------------------
 * Implements the async TaskPilotDataSource contract using local sample data
 * from src/data/mockData.ts.
 * Zero network calls, zero paid APIs, and zero artificial delays.
 */

import {
  DEMO_ACTIVITY,
  DEMO_AI_INSIGHTS,
  DEMO_DATA_VERSION,
  DEMO_PROMPT_SUGGESTIONS,
  DEMO_SAVED_REPORTS,
  DEMO_TASKS,
  DEMO_TEAM_MEMBERS,
  DEMO_VELOCITY,
  INITIAL_SETTINGS,
} from '../data/mockData.ts';
import { evaluateTeamAttention } from './attentionRadar.ts';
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
import { getAvailableHelpers, hasValidHourPair } from '../utils/workload.ts';
import type { TaskPilotDataSource } from './dataSource.ts';
import type { AssistantReply, IntegrationStatus, TaskItem, TeamMember } from '../types/index.ts';

export const DEMO_INTEGRATION_STATUS: IntegrationStatus = {
  mode: 'demo',
  connected: false,
  label: 'Demo Mode – Not Connected to Jira',
  siteUrl: null,
  projectKey: null,
  lastSyncedAt: null,
  datasetVersion: DEMO_DATA_VERSION,
  syncState: 'demo',
};

function buildDemoAssistantReply(
  prompt: string,
  currentTasks: TaskItem[],
  team: TeamMember[]
): AssistantReply {
  const q = prompt.toLowerCase();

  // Priority suggestion prompts (check before generic task summary so "Priority for TP-108" routes accurately)
  const hasPriorityIntent = /\bpriorit(?:y|ies|ize|ise)\b/.test(q);
  const requestedKey = findTaskKeyInPrompt(prompt);

  if (hasPriorityIntent && requestedKey) {
    const matchedTask = currentTasks.find(
      (task) => task.key.toUpperCase() === requestedKey
    );
    if (matchedTask) {
      const suggestion = suggestTaskPriority(matchedTask);
      return {
        text: formatPrioritySuggestionText(suggestion),
        suggestedSection: 'my-tasks',
      };
    }

    const availableKeys = currentTasks.slice(0, 6).map((t) => t.key);
    const keyHint =
      availableKeys.length > 0
        ? `\n\nAvailable task keys include: ${availableKeys.join(', ')}.`
        : '\n\nThere are currently no tasks loaded in the workspace.';

    return {
      text: `[Local Rule-Based Priority Suggestion · Advisory Only]\n\nTask ${requestedKey} was not found in the current workspace.${keyHint}`,
      suggestedSection: 'my-tasks',
    };
  }

  if (hasPriorityIntent) {
    const suggestions = suggestTaskPriorities(currentTasks);
    return {
      text: formatPrioritySuggestionsBatchText(suggestions),
      suggestedSection: 'my-tasks',
    };
  }

  // Individual task summary by explicit task key (e.g. "Summarize TP-108")
  if (requestedKey) {
    const matchedTask = currentTasks.find(
      (task) => task.key.toUpperCase() === requestedKey
    );
    if (matchedTask) {
      const summary = summarizeTask(matchedTask, team);
      return {
        text: formatTaskSummaryText(summary),
        suggestedSection: 'my-tasks',
      };
    }

    const availableKeys = currentTasks.slice(0, 6).map((t) => t.key);
    const keyHint =
      availableKeys.length > 0
        ? `\n\nAvailable task keys include: ${availableKeys.join(', ')}.`
        : '\n\nThere are currently no tasks loaded in the workspace.';

    return {
      text: `[Local Rule-Based Summary]\n\nTask ${requestedKey} was not found in the current workspace.${keyHint}`,
      suggestedSection: 'my-tasks',
    };
  }

  // Honest prompt guidance when user asks to summarize a task without giving a key
  const asksForGenericTaskSummary =
    /\b(summarize|summary|explain|details?\s+(?:of|for)|tell\s+me\s+about)\b/.test(q) &&
    /\b(a|an|this|one|specific)?\s*tasks?\b/.test(q) &&
    !q.includes('sprint') &&
    !q.includes('risk') &&
    !q.includes('block') &&
    !q.includes('overload') &&
    !q.includes('standup');

  if (asksForGenericTaskSummary) {
    const availableKeys = currentTasks.slice(0, 6).map((t) => t.key);
    const keyHint =
      availableKeys.length > 0
        ? `Available keys include: ${availableKeys.join(', ')}.`
        : 'There are currently no tasks loaded in the workspace.';
    return {
      text:
        '[Local Rule-Based Summary]\n\n' +
        'Please specify a task key so I can summarize that exact task (for example: "Summarize TP-108").\n\n' +
        keyHint,
      suggestedSection: 'my-tasks',
    };
  }

  // Targeted Sprint Insights & Team Workload Recommendations route
  // (placed carefully so existing Sprint summary / overload / risk prompts never collide)
  const asksForSprintInsights =
    /\b(sprint\s+insights?|workload\s+(?:insights?|recommendations?)|team\s+insights?|completion\s+patterns?|delayed\s+tasks?|improve\s+sprint)\b/.test(
      q
    );

  if (asksForSprintInsights) {
    const report = generateSprintInsights(currentTasks, team);
    return {
      text: formatSprintInsightsText(report),
      suggestedSection: 'overview',
    };
  }

  const total = currentTasks.length;
  const done = currentTasks.filter((t) => t.status === 'done').length;
  const inProgress = currentTasks.filter((t) => t.status === 'in-progress').length;
  const inReview = currentTasks.filter((t) => t.status === 'review').length;
  const todo = currentTasks.filter((t) => t.status === 'todo').length;
  const completionPct = total > 0 ? Math.round((done / total) * 100) : 0;

  const atRisk = currentTasks.filter(
    (t) => t.aiRiskFlag === 'at-risk' || t.aiRiskFlag === 'blocked'
  );
  const withCapacity = team.filter(hasValidHourPair);
  const overloaded = withCapacity.filter((m) => m.assignedHours > m.capacityHours);
  const availableHelpers = getAvailableHelpers(team, 6);

  if (q.includes('overload') || q.includes('capacity') || q.includes('workload') || q.includes('who')) {
    if (overloaded.length === 0) {
      return {
        text:
          '[Demo AI Reply — Local Simulation]\n\n' +
          'Good news: no team members are currently over 100% capacity in the demo dataset.',
        suggestedSection: 'team-insights',
      };
    }
    const names = overloaded
      .map(
        (m) =>
          `• ${m.name} (${m.role}): ${m.assignedHours}h / ${m.capacityHours}h (${Math.round((m.assignedHours / m.capacityHours) * 100)}%)`
      )
      .join('\n');
    const topHelper = availableHelpers[0];
    const helper = topHelper
      ? `\n\nSuggested rebalance: ${topHelper.member.name} has ${topHelper.openHours}h open and could assist with reviews or design polish.`
      : '';
    return {
      text: `[Demo AI Reply — Local Simulation]\n\nTeam members above capacity:\n${names}${helper}`,
      suggestedSection: 'team-insights',
    };
  }

  if (q.includes('risk') || q.includes('block') || q.includes('urgent')) {
    if (atRisk.length === 0) {
      return {
        text:
          '[Demo AI Reply — Local Simulation]\n\nNo tasks are currently flagged as blocked or at risk.',
        suggestedSection: 'my-tasks',
      };
    }
    const list = atRisk
      .map(
        (t) =>
          `• ${t.key}: ${t.title} (${t.aiRiskFlag?.toUpperCase()})\n  Note: ${t.aiNote ?? 'Needs quick check-in.'}`
      )
      .join('\n');
    return {
      text: `[Demo AI Reply — Local Simulation]\n\nFound ${atRisk.length} task(s) needing attention:\n\n${list}`,
      suggestedSection: 'my-tasks',
    };
  }

  // Specific full Daily Standup & Progress Report route
  // (placed BEFORE the existing "standup"/"update" and "sprint"/"report" branches so
  //  every existing prompt keeps its exact original response and navigation target)
  const asksForFullStandupReport =
    /\b(progress\s+report|standup\s+(?:and\s+progress\s+)?report|daily\s+progress\s+report|full\s+standup\s+report)\b/.test(
      q
    );

  if (asksForFullStandupReport) {
    const report = generateDailyStandupReport(currentTasks, team, {
      integrationStatus: DEMO_INTEGRATION_STATUS,
    });
    return {
      text: formatDailyStandupReportText(report),
      suggestedSection: 'reports',
    };
  }

  if (q.includes('standup') || q.includes('update')) {
    const doneList = currentTasks
      .filter((t) => t.status === 'done')
      .slice(0, 3)
      .map((t) => `• ${t.key}: ${t.title}`)
      .join('\n');
    const activeList = currentTasks
      .filter((t) => t.status === 'in-progress')
      .slice(0, 3)
      .map((t) => `• ${t.key}: ${t.title}`)
      .join('\n');
    return {
      text:
        `[Demo AI Reply — Standup Draft]\n\n` +
        `Completed:\n${doneList || '• None yet'}\n\n` +
        `In Progress:\n${activeList || '• None currently'}\n\n` +
        `Blockers:\n${atRisk.length > 0 ? atRisk.map((t) => `• ${t.key} (${t.aiNote ?? 'Pending decision'})`).join('\n') : '• No blockers reported.'}`,
      suggestedSection: 'overview',
    };
  }

  if (q.includes('jira') || q.includes('connect') || q.includes('forge') || q.includes('phase 3')) {
    return {
      text:
        '[Demo AI Reply — Architecture Note]\n\n' +
        'Right now TaskPilot AI runs 100% locally in Demo Mode — no Jira account, paid API, or Forge registration is active.\n\n' +
        'All sample records live inside src/data/mockData.ts and flow asynchronously through src/services/serviceFactory.ts -> demoService.ts. When you are ready for a later phase, src/services/jiraService.ts can replace the active data source without redesigning the UI.',
      suggestedSection: 'settings',
    };
  }

  if (q.includes('sprint') || q.includes('progress') || q.includes('summary') || q.includes('report')) {
    return {
      text:
        `[Demo AI Reply — Sprint 14 Snapshot]\n\n` +
        `• Total tasks: ${total}\n` +
        `• Done: ${done} (${completionPct}%)\n` +
        `• In Review: ${inReview}\n` +
        `• In Progress: ${inProgress}\n` +
        `• To Do: ${todo}\n` +
        `• Flagged items: ${atRisk.length}\n\n` +
        `You can also export this exact snapshot as a CSV file from the Reports page.`,
      suggestedSection: 'reports',
    };
  }

  return {
    text:
      `[Demo AI Reply — Local Simulation]\n\n` +
      `I analyzed your current demo workspace (${total} tasks, ${done} done, ${atRisk.length} flagged). Try asking me about:\n` +
      `• "Summarize Sprint 14 progress"\n` +
      `• "Who is overloaded this week?"\n` +
      `• "Which tasks are at risk or blocked?"\n` +
      `• "Draft a daily standup update"\n\n` +
      `Note: Responses are generated locally with rule-based logic (no paid AI APIs).`,
    suggestedSection: 'overview',
  };
}

export const demoService: TaskPilotDataSource = {
  getIntegrationStatus: () => Promise.resolve({ ...DEMO_INTEGRATION_STATUS }),
  getInitialSettings: () =>
    Promise.resolve({
      ...INITIAL_SETTINGS,
      notifications: { ...INITIAL_SETTINGS.notifications },
    }),
  getTasks: () => Promise.resolve(DEMO_TASKS.map((t) => ({ ...t }))),
  getTeamMembers: () => Promise.resolve(DEMO_TEAM_MEMBERS.map((m) => ({ ...m }))),
  getVelocity: () => Promise.resolve(DEMO_VELOCITY.map((v) => ({ ...v }))),
  getActivity: () => Promise.resolve(DEMO_ACTIVITY.map((a) => ({ ...a }))),
  getAIInsights: () => Promise.resolve(DEMO_AI_INSIGHTS.map((i) => ({ ...i }))),
  getReports: () => Promise.resolve(DEMO_SAVED_REPORTS.map((r) => ({ ...r }))),
  getPromptSuggestions: () => Promise.resolve([...DEMO_PROMPT_SUGGESTIONS]),
  getAttentionSignals: (currentTasks, team, referenceDate = new Date()) =>
    Promise.resolve(evaluateTeamAttention(currentTasks, team, { referenceDate })),
  generateAssistantReply: (prompt, currentTasks, team) =>
    Promise.resolve(buildDemoAssistantReply(prompt, currentTasks, team)),
};
