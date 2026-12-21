/**
 * OverviewPage.tsx
 * Main dashboard landing screen displaying KPI cards, sprint velocity,
 * task status distribution, AI insights, recent activity, and quick actions.
 */

import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  TrendingUp,
  Sparkles,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import { EmptyState } from '../components/AsyncState';
import { AttentionRadarPanel } from '../components/AttentionRadarPanel';
import { StatusDonutChart, VelocityBarChart } from '../components/Charts';
import { PriorityBadge, RiskBadge, StatusBadge } from '../components/StatusBadge';
import type {
  ActivityItem,
  AIInsight,
  AttentionSignal,
  NavSection,
  SprintVelocityPoint,
  TaskItem,
  TeamMember,
} from '../types';

interface OverviewPageProps {
  tasks: TaskItem[];
  teamMembers: TeamMember[];
  velocity: SprintVelocityPoint[];
  activity: ActivityItem[];
  insights: AIInsight[];
  attentionSignals: AttentionSignal[];
  onNavigate: (section: NavSection) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  tasks,
  teamMembers,
  velocity,
  activity,
  insights,
  attentionSignals,
  onNavigate,
}) => {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'in-progress').length;
  const reviewTasks = tasks.filter((t) => t.status === 'review').length;
  const todoTasks = tasks.filter((t) => t.status === 'todo').length;
  const atRiskTasks = tasks.filter(
    (t) => t.status !== 'done' && (t.aiRiskFlag === 'at-risk' || t.aiRiskFlag === 'blocked')
  );

  const totalPoints = tasks.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const completedPoints = tasks
    .filter((t) => t.status === 'done')
    .reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const completionPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const upcomingTasks = tasks
    .filter((t) => t.status !== 'done')
    .sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    })
    .slice(0, 4);

  const memberMap = new Map(teamMembers.map((m) => [m.id, m]));

  return (
    <>
      <div className="demo-strip">
        <div>
          <strong>Demo Mode – Not Connected to Jira:</strong> Metrics, tasks, and AI highlights below
          use isolated sample data from <span className="mono">src/data/mockData.ts</span>.
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('settings')}>
          Connection Details
        </button>
      </div>

      {/* KPI Summary Row */}
      <section className="grid-kpi" aria-label="Key metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Sprint Completion</span>
            <div className="kpi-icon" style={{ background: 'var(--color-success-soft)', color: 'var(--color-success)' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="kpi-value">{completionPct}%</div>
          <div className="kpi-meta">
            <span className="badge badge-success">{doneTasks}/{totalTasks} done</span>
            <span>{completedPoints} / {totalPoints} pts</span>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active In Progress</span>
            <div className="kpi-icon" style={{ background: 'var(--color-info-soft)', color: 'var(--color-info)' }}>
              <Clock size={18} />
            </div>
          </div>
          <div className="kpi-value">{inProgressTasks + reviewTasks}</div>
          <div className="kpi-meta">
            <span>{inProgressTasks} building · {reviewTasks} in review</span>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Risk / Blocked Items</span>
            <div className="kpi-icon" style={{ background: 'var(--color-warning-soft)', color: 'var(--color-warning)' }}>
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="kpi-value">{atRiskTasks.length}</div>
          <div className="kpi-meta">
            <span className="badge badge-warning">Needs attention</span>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Team Velocity (Avg)</span>
            <div className="kpi-icon" style={{ background: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}>
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="kpi-value">
            {velocity.length > 0
              ? `${Math.round(velocity.reduce((s, v) => s + v.completed, 0) / velocity.length)} pts`
              : '—'}
          </div>
          <div className="kpi-meta">
            <span className="badge badge-info">
              {velocity.length === 0
                ? 'No sprints yet'
                : velocity.length === 1
                ? 'Last 1 sprint'
                : `Last ${velocity.length} sprints`}
            </span>
          </div>
        </div>
      </section>

      {/* Velocity + Status Breakdown */}
      <section className="grid-main-aside">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Sprint Velocity Trend</h2>
              <p className="card-subtitle">Planned vs. completed story points (demo data)</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('reports')}>
              Full Report <ArrowRight size={14} />
            </button>
          </div>
          <VelocityBarChart data={velocity} />
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Task Status Breakdown</h2>
              <p className="card-subtitle">Sprint 14 active work distribution</p>
            </div>
          </div>
          <StatusDonutChart
            centerLabel="Tasks"
            segments={[
              { label: 'Done', value: doneTasks, color: 'var(--color-success)' },
              { label: 'In Review', value: reviewTasks, color: 'var(--color-warning)' },
              { label: 'In Progress', value: inProgressTasks, color: 'var(--color-info)' },
              { label: 'To Do', value: todoTasks, color: 'var(--border-strong)' },
            ]}
          />
        </div>
      </section>

      {/* Team Attention Radar (Advisory, live from async data layer) */}
      <AttentionRadarPanel signals={attentionSignals} teamMembers={teamMembers} />

      {/* AI Insights + Activity */}
      <section className="grid-main-aside">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={17} style={{ color: 'var(--accent-ai)' }} />
                AI Sprint Highlights
              </h2>
              <p className="card-subtitle">Simulated local analysis — zero paid API calls</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate('ai-assistant')}
            >
              Ask AI Assistant
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {insights.length === 0 ? (
              <EmptyState
                compact
                title="No AI highlights yet"
                description="Refresh or check back once tasks are available in the workspace."
              />
            ) : (
              insights.map((ins) => (
              <div
                key={ins.id}
                style={{
                  padding: '14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {ins.title}
                  </span>
                  <span
                    className={`badge ${
                      ins.impact === 'High'
                        ? 'badge-danger'
                        : ins.impact === 'Medium'
                        ? 'badge-warning'
                        : 'badge-ai'
                    }`}
                  >
                    {ins.category} · {ins.impact}
                  </span>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{ins.summary}</p>
                <p style={{ fontSize: '12px', color: 'var(--accent-primary)', fontWeight: 500 }}>
                  Suggested action: {ins.recommendedAction}
                </p>
              </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Activity</h2>
              <p className="card-subtitle">Latest demo workspace updates</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {activity.length === 0 ? (
              <EmptyState
                compact
                title="No recent activity"
                description="Updates will appear here once tasks or milestones change."
              />
            ) : (
              activity.map((item) => (
              <div key={item.id} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div className="avatar avatar-sm" style={{ background: item.avatarColor }}>
                  {item.initials}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{item.actor}</strong>{' '}
                    {item.action}{' '}
                    <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{item.target}</span>
                  </p>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{item.timeAgo}</span>
                </div>
              </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Upcoming Deadlines Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={17} style={{ color: 'var(--accent-primary)' }} />
              Upcoming Deadlines
            </h2>
            <p className="card-subtitle">Open tasks sorted by due date</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('my-tasks')}>
            Manage All Tasks <ArrowRight size={14} />
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Task</th>
                <th>Assignee</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Due Date</th>
              </tr>
            </thead>
            <tbody>
              {upcomingTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 0 }}>
                    <EmptyState
                      compact
                      title="No upcoming open tasks"
                      description="All tasks are completed or no tasks are currently loaded."
                      actionLabel="Open My Tasks"
                      onAction={() => onNavigate('my-tasks')}
                    />
                  </td>
                </tr>
              ) : (
                upcomingTasks.map((task) => {
                const assignee = task.assigneeId ? memberMap.get(task.assigneeId) : undefined;
                return (
                  <tr key={task.id}>
                    <td className="mono" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {task.key}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{task.title}</div>
                      {task.aiRiskFlag && task.aiRiskFlag !== 'none' && (
                        <div style={{ marginTop: '4px' }}>
                          <RiskBadge flag={task.aiRiskFlag} />
                        </div>
                      )}
                    </td>
                    <td>
                      {assignee ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div className="avatar avatar-sm" style={{ background: assignee.avatarColor }}>
                            {assignee.initials}
                          </div>
                          <span style={{ fontSize: '13px' }}>{assignee.name}</span>
                        </div>
                      ) : (
                        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Unassigned</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={task.status} />
                    </td>
                    <td>
                      <PriorityBadge priority={task.priority} />
                    </td>
                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {task.dueDate ?? '—'}
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
