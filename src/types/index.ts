/**
 * TaskPilot AI — Shared TypeScript Data Models
 *
 * These interfaces describe the shape of our data across the entire app.
 * Both the current Demo Mode (mockData.ts) and the future Jira Cloud adapter
 * (jiraService.ts) return data matching these exact types, so the UI
 * components will not need to be rewritten when Jira is connected later.
 */

export type NavSection =
  | 'overview'
  | 'my-tasks'
  | 'team-insights'
  | 'ai-assistant'
  | 'reports'
  | 'settings';

export type TaskStatus = 'todo' | 'in-progress' | 'review' | 'done';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type DataSourceMode = 'demo' | 'jira';

export type ThemeMode = 'light' | 'dark';

export type TaskCategory =
  | 'Frontend'
  | 'Backend'
  | 'AI / ML'
  | 'Design'
  | 'QA'
  | 'DevOps'
  | (string & {});

export type JiraStatusCategory = 'new' | 'indeterminate' | 'done';

export interface TaskItem {
  id: string;
  key: string; // Example: "TP-101" (looks like a Jira issue key)
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  category: TaskCategory;
  storyPoints: number | null;
  dueDate: string | null; // ISO date string YYYY-MM-DD when available
  sprint: string | null;
  aiRiskFlag?: 'none' | 'at-risk' | 'blocked';
  aiNote?: string;
  // Optional metadata used by Team Attention Radar and future Jira mapping
  updatedAt?: string | null;
  isBlocked?: boolean;
  blockerKeys?: string[];
  statusName?: string;
  statusCategory?: JiraStatusCategory;
  issueType?: string;
  labels?: string[];
  components?: string[];
  projectKey?: string;
}

export type AttentionRuleId =
  | 'overdue'
  | 'approaching-deadline'
  | 'stale'
  | 'blocked'
  | 'team-overload';

export type AttentionSeverity = 'high' | 'medium';

export interface AttentionSignal {
  id: string;
  ruleId: AttentionRuleId;
  severity: AttentionSeverity;
  title: string;
  explanation: string;
  recommendedStep: string;
  taskKey?: string;
  assigneeId?: string | null;
  teamMemberId?: string;
  evidence: {
    dueDate?: string;
    daysOverdue?: number;
    daysRemaining?: number;
    updatedAt?: string;
    daysSinceUpdate?: number;
    blockerKeys?: string[];
    assignedHours?: number;
    capacityHours?: number;
    utilizationPercent?: number;
  };
}

export interface TeamMember {
  id: string;
  name: string;
  initials: string;
  role: string;
  avatarColor: string;
  capacityHours: number | null; // null when unavailable (e.g., future Jira Mode)
  assignedHours: number | null; // null when unavailable (e.g., future Jira Mode)
  completedThisSprint: number;
  activeTasks: number;
  focusScore: number | null; // 0-100 demo metric; null when unavailable in Jira Mode
  availability: 'Available' | 'Busy' | 'Overloaded' | 'Unknown';
}

export interface SprintVelocityPoint {
  sprint: string;
  planned: number;
  completed: number;
}

export interface ActivityItem {
  id: string;
  actor: string;
  initials: string;
  avatarColor: string;
  action: string;
  target: string;
  timeAgo: string;
  type: 'task' | 'comment' | 'ai' | 'milestone';
}

export interface AIInsight {
  id: string;
  title: string;
  summary: string;
  impact: 'High' | 'Medium' | 'Low';
  category: 'Risk' | 'Workload' | 'Velocity' | 'Quality';
  recommendedAction: string;
}

export interface AssistantReply {
  text: string;
  suggestedSection?: Exclude<NavSection, 'ai-assistant'>;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestedSection?: Exclude<NavSection, 'ai-assistant'>;
}

export interface SavedReport {
  id: string;
  title: string;
  type: 'Sprint Summary' | 'Team Workload' | 'Risk Audit' | 'Executive Brief';
  dateRange: string;
  generatedOn: string;
  format: 'CSV' | 'Summary';
}

export type IntegrationSyncState =
  | 'demo'
  | 'disconnected'
  | 'syncing'
  | 'synced'
  | 'error';

export interface IntegrationStatus {
  mode: DataSourceMode;
  connected: boolean;
  label: string;
  siteUrl: string | null;
  projectKey: string | null;
  lastSyncedAt: string | null;
  datasetVersion?: string;
  syncState?: IntegrationSyncState;
}

export interface PaginationState {
  readonly truncated: boolean;
  readonly nextPageToken: string | null;
  readonly requestedLimit: number;
  readonly loadedCount: number;
}

export interface NotificationSettings {
  dailyDigest: boolean;
  riskAlerts: boolean;
  workloadWarnings: boolean;
  sprintSummary: boolean;
}

export interface WorkspaceSettings {
  workspaceName: string;
  userName: string;
  userRole: string;
  theme: ThemeMode;
  notifications: NotificationSettings;
}

/* ---- Shared Read-Only Resolver Envelope Contract (Frontend & Backend) ---- */

export type ResolverErrorCode =
  | 'INVALID_CONTEXT'
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'MALFORMED_RESPONSE'
  | 'UPSTREAM_ERROR';

export interface ResolverErrorPayload {
  code: ResolverErrorCode;
  message: string;
  status?: number;
}

export type ResolverResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ResolverErrorPayload };

export interface JiraDashboardPayload {
  projectKey: string;
  tasks: TaskItem[];
  teamMembers: TeamMember[];
  attentionSignals: AttentionSignal[];
  nextPageToken: string | null;
  truncated: boolean;
  discoveredFields: {
    storyPointsFieldId: string | null;
    flaggedFieldId: string | null;
  };
  meta: {
    mode: 'jira';
    readOnly: true;
    fetchedAt: string;
    requestedLimit: number;
  };
}

/* ---- Local Rule-Based AI Task Summary Engine Types ---- */

export type TaskSummaryMissingField =
  | 'title'
  | 'description'
  | 'assignee'
  | 'dueDate';

export interface TaskSummaryResult {
  taskKey: string;
  headline: string;
  briefSummary: string;
  bullets: string[];
  missingFields: TaskSummaryMissingField[];
  sourceFieldsUsed: string[];
  mode: 'rule-based-local';
}

/* ---- Local Rule-Based Smart Task Priority Suggestion Types ---- */

export type PrioritySuggestionDirection = 'keep' | 'raise';

export type PrioritySuggestionFactor =
  | 'completed'
  | 'overdue'
  | 'due-soon'
  | 'deadline-approaching'
  | 'explicit-blocker'
  | 'at-risk-flag'
  | 'stale'
  | 'unassigned-high-effort'
  | 'not-started-near-due'
  | 'no-escalation-signals';

export interface PrioritySuggestionEvidence {
  factor: PrioritySuggestionFactor;
  points: number;
  detail: string;
}

export interface PrioritySuggestionResult {
  taskKey: string;
  currentPriority: TaskPriority;
  suggestedPriority: TaskPriority;
  changeDirection: PrioritySuggestionDirection;
  urgencyScore: number;
  reasons: string[];
  evidence: PrioritySuggestionEvidence[];
  missingFields: TaskSummaryMissingField[];
  mode: 'rule-based-local';
}

/* ---- Local Rule-Based Sprint Insights & Workload Recommendation Types ---- */

export type MemberCapacityStatus =
  | 'overloaded'
  | 'high-load'
  | 'balanced'
  | 'underutilized'
  | 'unavailable';

export interface SprintProgressMetrics {
  totalTasks: number;
  doneCount: number;
  inReviewCount: number;
  inProgressCount: number;
  todoCount: number;
  unfinishedCount: number;
  taskCompletionPercent: number | null;
  estimatedTaskCount: number;
  unestimatedTaskCount: number;
  totalEstimatedPoints: number;
  completedEstimatedPoints: number;
  inReviewEstimatedPoints: number;
  storyPointCompletionPercent: number | null;
}

export interface MemberWorkloadInsight {
  memberId: string;
  name: string;
  role: string;
  assignedTaskCount: number;
  completedTaskCount: number;
  activeTaskCount: number;
  assignedEstimatedPoints: number | null;
  capacityHours: number | null;
  assignedHours: number | null;
  availableHours: number | null;
  utilizationPercent: number | null;
  capacityStatus: MemberCapacityStatus;
}

export interface DelayPatternMetrics {
  overdueTaskKeys: string[];
  dueSoonTaskKeys: string[];
  approachingTaskKeys: string[];
  staleTaskKeys: string[];
  explicitlyBlockedTaskKeys: string[];
  atRiskTaskKeys: string[];
  inReviewTaskKeys: string[];
  unassignedTaskKeys: string[];
}

export interface CategoryCompletionMetric {
  category: string;
  total: number;
  done: number;
  completionPercent: number;
}

export type SprintRecommendationRuleId =
  | 'overdue-tasks'
  | 'blocked-tasks'
  | 'capacity-overload'
  | 'review-bottleneck'
  | 'approaching-deadlines'
  | 'stale-tasks'
  | 'unassigned-work'
  | 'task-count-skew'
  | 'incomplete-data';

export interface SprintRecommendation {
  id: SprintRecommendationRuleId;
  priority: 'high' | 'medium' | 'low';
  title: string;
  reason: string;
  action: string;
  evidenceKeys: string[];
}

export interface SprintDataCoverage {
  tasksTotal: number;
  tasksWithDueDate: number;
  tasksWithStoryPoints: number;
  tasksWithUpdatedAt: number;
  tasksWithAssignee: number;
  membersTotal: number;
  membersWithCapacity: number;
}

export interface SprintInsightsReport {
  progress: SprintProgressMetrics;
  workload: {
    members: MemberWorkloadInsight[];
    totalCapacityHours: number | null;
    totalAssignedHours: number | null;
    teamUtilizationPercent: number | null;
    overloadedMemberIds: string[];
    availableHelperIds: string[];
  };
  delays: DelayPatternMetrics;
  completionByCategory: CategoryCompletionMetric[];
  recommendations: SprintRecommendation[];
  dataCoverage: SprintDataCoverage;
  mode: 'rule-based-local';
}

/* ---- Local Rule-Based Daily Standup & Progress Report Types ---- */

export interface StandupTaskEntry {
  key: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeLabel: string;
  dueDate: string | null;
  storyPoints: number | null;
  blockerKeys: string[];
  explicitNote: string | null;
}

export interface StandupDeadlineEntry {
  key: string;
  title: string;
  assigneeLabel: string;
  dueDate: string;
  bucket: 'overdue' | 'due-soon' | 'approaching';
  dayOffset: number;
}

export interface StandupTeamSummary {
  progress: SprintProgressMetrics;
  totalCapacityHours: number | null;
  totalAssignedHours: number | null;
  teamUtilizationPercent: number | null;
  overloadedMembers: string[];
  availableHelpers: string[];
}

export interface DailyStandupReport {
  reportDate: string;
  dataSourceMode: DataSourceMode;
  dataSourceLabel: string;
  completedTasks: StandupTaskEntry[];
  inProgressTasks: StandupTaskEntry[];
  inReviewTasks: StandupTaskEntry[];
  todoCount: number;
  blockedTasks: StandupTaskEntry[];
  atRiskTasks: StandupTaskEntry[];
  upcomingDeadlines: StandupDeadlineEntry[];
  priorityRaises: PrioritySuggestionResult[];
  teamSummary: StandupTeamSummary;
  missingDataNotes: string[];
  dataCoverage: SprintDataCoverage;
  mode: 'rule-based-local';
}
