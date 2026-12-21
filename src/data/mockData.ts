/**
 * TaskPilot AI — DEMO SAMPLE DATA (mockData.ts)
 * ----------------------------------------------------------------------------
 * IMPORTANT: Everything in this file is FAKE sample data used strictly for
 * Phase 2 UI prototyping ("Demo Mode – Not Connected to Jira").
 *
 * When real Jira integration is built in a later phase, UI pages will keep
 * calling src/services/dataSource.ts — this file can simply be bypassed or
 * used only when the app is explicitly in Demo Mode.
 */

import type {
  ActivityItem,
  AIInsight,
  SavedReport,
  SprintVelocityPoint,
  TaskItem,
  TeamMember,
  WorkspaceSettings,
} from '../types';

export const DEMO_DATA_VERSION = '2026.12-demo';

export const INITIAL_SETTINGS: WorkspaceSettings = {
  workspaceName: 'TaskPilot Demo Workspace',
  userName: 'Alex Morgan',
  userRole: 'Product Lead (Demo)',
  theme: 'light',
  notifications: {
    dailyDigest: true,
    riskAlerts: true,
    workloadWarnings: true,
    sprintSummary: false,
  },
};

export const DEMO_TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'tm-1',
    name: 'Alex Morgan',
    initials: 'AM',
    role: 'Product Lead',
    avatarColor: '#4f46e5',
    capacityHours: 36,
    assignedHours: 29,
    completedThisSprint: 0,
    activeTasks: 2,
    focusScore: 88,
    availability: 'Available',
  },
  {
    id: 'tm-2',
    name: 'Priya Nair',
    initials: 'PN',
    role: 'Frontend Engineer',
    avatarColor: '#0891b2',
    capacityHours: 40,
    assignedHours: 44,
    completedThisSprint: 0,
    activeTasks: 2,
    focusScore: 76,
    availability: 'Overloaded',
  },
  {
    id: 'tm-3',
    name: 'Daniel Kim',
    initials: 'DK',
    role: 'Backend Engineer',
    avatarColor: '#059669',
    capacityHours: 40,
    assignedHours: 35,
    completedThisSprint: 1,
    activeTasks: 1,
    focusScore: 91,
    availability: 'Busy',
  },
  {
    id: 'tm-4',
    name: 'Sofia Patel',
    initials: 'SP',
    role: 'Product Designer',
    avatarColor: '#db2777',
    capacityHours: 35,
    assignedHours: 24,
    completedThisSprint: 2,
    activeTasks: 0,
    focusScore: 93,
    availability: 'Available',
  },
  {
    id: 'tm-5',
    name: 'Marcus Reed',
    initials: 'MR',
    role: 'QA & Release Lead',
    avatarColor: '#d97706',
    capacityHours: 38,
    assignedHours: 31,
    completedThisSprint: 1,
    activeTasks: 1,
    focusScore: 85,
    availability: 'Busy',
  },
];

export const DEMO_TASKS: TaskItem[] = [
  {
    id: 'task-1',
    key: 'TP-101',
    title: 'Design reusable SaaS dashboard design tokens',
    description:
      'Create CSS custom properties for surfaces, text contrast, semantic badges, spacing, and dark theme overrides.',
    status: 'done',
    priority: 'high',
    assigneeId: 'tm-4',
    category: 'Design',
    storyPoints: 5,
    dueDate: '2026-12-18',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
    aiNote: 'Completed ahead of schedule and ready for component reuse.',
  },
  {
    id: 'task-2',
    key: 'TP-102',
    title: 'Build responsive sidebar and top navigation shell',
    description:
      'Implement desktop fixed sidebar, mobile slide-out drawer, theme toggle, and persistent Demo Mode badge.',
    status: 'in-progress',
    priority: 'high',
    assigneeId: 'tm-2',
    category: 'Frontend',
    storyPoints: 8,
    dueDate: '2026-12-21',
    sprint: 'Sprint 14',
    aiRiskFlag: 'at-risk',
    aiNote: 'Priya is currently at 110% sprint capacity. Consider pairing or deferring TP-108.',
  },
  {
    id: 'task-3',
    key: 'TP-103',
    title: 'Define Jira adapter interface contract',
    description:
      'Document TypeScript service interfaces so future Jira REST/Forge integration plugs in cleanly without UI changes.',
    status: 'review',
    priority: 'medium',
    assigneeId: 'tm-3',
    category: 'Backend',
    storyPoints: 5,
    dueDate: '2026-12-22',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
    aiNote: 'Code structure cleanly isolates mock data from future API adapters.',
  },
  {
    id: 'task-4',
    key: 'TP-104',
    title: 'Prototype local AI Assistant prompt library',
    description:
      'Provide instant client-side summary prompts for daily standups, sprint risks, and task prioritization.',
    status: 'in-progress',
    priority: 'high',
    assigneeId: 'tm-1',
    category: 'AI / ML',
    storyPoints: 5,
    dueDate: '2026-12-23',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
    aiNote: 'Uses zero paid APIs during Phase 2 prototype.',
  },
  {
    id: 'task-5',
    key: 'TP-105',
    title: 'Verify mobile breakpoints across 6 dashboard views',
    description:
      'Check layout spacing, horizontal table scroll, and touch targets at 375px, 768px, and 1280px viewports.',
    status: 'todo',
    priority: 'medium',
    assigneeId: 'tm-5',
    category: 'QA',
    storyPoints: 3,
    dueDate: '2026-12-24',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  },
  {
    id: 'task-6',
    key: 'TP-106',
    title: 'Add CSV export for sprint status reports',
    description:
      'Generate a downloadable CSV summary directly in the browser from the active sprint task list.',
    status: 'done',
    priority: 'low',
    assigneeId: 'tm-3',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-19',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  },
  {
    id: 'task-7',
    key: 'TP-107',
    title: 'Draft future Forge app permissions checklist',
    description:
      'Prepare read-only Jira scope documentation for Phase 3 review without registering any app or billing plan.',
    status: 'todo',
    priority: 'low',
    assigneeId: 'tm-1',
    category: 'DevOps',
    storyPoints: 2,
    dueDate: '2026-12-26',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  },
  {
    id: 'task-8',
    key: 'TP-108',
    title: 'Refine team workload alert thresholds',
    description:
      'Flag any team member whose assigned sprint hours exceed 100% of available capacity.',
    status: 'review',
    priority: 'urgent',
    assigneeId: 'tm-2',
    category: 'Frontend',
    storyPoints: 5,
    dueDate: '2026-12-20',
    sprint: 'Sprint 14',
    aiRiskFlag: 'blocked',
    aiNote: 'Waiting on confirmation of default team working-hours assumption (35–40h/week).',
  },
  {
    id: 'task-9',
    key: 'TP-109',
    title: 'Create empty-state guidance for unconnected Jira card',
    description:
      'Show clearly in Settings that Demo Mode is active and future Jira Cloud connection is optional.',
    status: 'done',
    priority: 'medium',
    assigneeId: 'tm-4',
    category: 'Design',
    storyPoints: 2,
    dueDate: '2026-12-17',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  },
  {
    id: 'task-10',
    key: 'TP-110',
    title: 'Automate TypeScript strict check before build',
    description:
      'Ensure npm run build executes tsc --noEmit prior to bundling with Vite.',
    status: 'done',
    priority: 'high',
    assigneeId: 'tm-5',
    category: 'DevOps',
    storyPoints: 2,
    dueDate: '2026-12-18',
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  },
];

/**
 * Separate illustrative sprint velocity series (story points across S9–S14).
 * NOTE: This array is NOT computed live from DEMO_TASKS (Sprints 9–13 have no
 * entries in DEMO_TASKS). Keep velocity metrics distinct from DEMO_TASKS task
 * completion (4/10 done = 40%) and story-point completion (12/40 done = 30%).
 */
export const DEMO_VELOCITY: SprintVelocityPoint[] = [
  { sprint: 'Sprint 9', planned: 32, completed: 28 },
  { sprint: 'Sprint 10', planned: 36, completed: 33 },
  { sprint: 'Sprint 11', planned: 38, completed: 36 },
  { sprint: 'Sprint 12', planned: 40, completed: 35 },
  { sprint: 'Sprint 13', planned: 42, completed: 40 },
  { sprint: 'Sprint 14', planned: 40, completed: 29 },
];

export const DEMO_ACTIVITY: ActivityItem[] = [
  {
    id: 'act-1',
    actor: 'TaskPilot AI (Demo)',
    initials: 'AI',
    avatarColor: '#6d28d9',
    action: 'flagged workload risk on',
    target: 'TP-108 (Priya Nair at 110%)',
    timeAgo: '14 mins ago',
    type: 'ai',
  },
  {
    id: 'act-2',
    actor: 'Daniel Kim',
    initials: 'DK',
    avatarColor: '#059669',
    action: 'moved to Review',
    target: 'TP-103 Jira adapter interface',
    timeAgo: '48 mins ago',
    type: 'task',
  },
  {
    id: 'act-3',
    actor: 'Sofia Patel',
    initials: 'SP',
    avatarColor: '#db2777',
    action: 'completed',
    target: 'TP-101 Design tokens & dark mode',
    timeAgo: '2 hours ago',
    type: 'milestone',
  },
  {
    id: 'act-4',
    actor: 'Marcus Reed',
    initials: 'MR',
    avatarColor: '#d97706',
    action: 'commented on',
    target: 'TP-105 Mobile breakpoint checklist',
    timeAgo: '3 hours ago',
    type: 'comment',
  },
];

export const DEMO_AI_INSIGHTS: AIInsight[] = [
  {
    id: 'ins-1',
    title: 'Sprint 14: 40% task completion · 30% story points done',
    summary:
      'Sample task list shows 4/10 tasks Done (40%), 12/40 story points Done (30%), and 2 tasks (10 pts) In Review. Separate sprint velocity series tracks 29/40 pts (demo history); unblocking TP-108 before Dec 20 helps delivery.',
    impact: 'Medium',
    category: 'Velocity',
    recommendedAction: 'Confirm team weekly hour baseline to clear the blocker.',
  },
  {
    id: 'ins-2',
    title: 'Capacity imbalance detected for Priya Nair',
    summary:
      'Priya is assigned 44h against a 40h demo capacity (110%), while Sofia Patel has 11h of open bandwidth.',
    impact: 'High',
    category: 'Workload',
    recommendedAction: 'Move UI polish review from TP-102 or pair Sofia on styling.',
  },
  {
    id: 'ins-3',
    title: 'Zero external paid API calls in current build',
    summary:
      'All AI Assistant suggestions, charts, and CSV exports run locally in the browser using isolated demo data.',
    impact: 'Low',
    category: 'Quality',
    recommendedAction: 'Keep mock data separated in src/data/mockData.ts until Phase 3.',
  },
];

export const DEMO_SAVED_REPORTS: SavedReport[] = [
  {
    id: 'rep-1',
    title: 'Sprint 14 Progress Snapshot',
    type: 'Sprint Summary',
    dateRange: 'Dec 11 – Dec 24, 2026',
    generatedOn: 'Dec 19, 2026',
    format: 'CSV',
  },
  {
    id: 'rep-2',
    title: 'Q4 Team Capacity & Focus Audit',
    type: 'Team Workload',
    dateRange: 'Oct 1 – Dec 19, 2026',
    generatedOn: 'Dec 18, 2026',
    format: 'Summary',
  },
  {
    id: 'rep-3',
    title: 'Blocked & At-Risk Tasks Log',
    type: 'Risk Audit',
    dateRange: 'Sprint 14 Active',
    generatedOn: 'Dec 17, 2026',
    format: 'CSV',
  },
  {
    id: 'rep-4',
    title: 'Phase 2 UI Prototype Brief',
    type: 'Executive Brief',
    dateRange: 'Phase 2 Milestone',
    generatedOn: 'Dec 16, 2026',
    format: 'Summary',
  },
];

export const DEMO_PROMPT_SUGGESTIONS: string[] = [
  'Summarize TP-108',
  'Suggest task priorities',
  'Sprint insights and workload recommendations',
  'Generate daily standup and progress report',
  'Summarize Sprint 14 progress',
  'Who is overloaded this week?',
  'Which tasks are at risk or blocked?',
  'Draft a daily standup update',
  'How will Jira connect later?',
];
