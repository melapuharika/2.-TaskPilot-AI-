/**
 * TeamInsightsPage.tsx
 * Highlights team capacity, workload distribution bars, focus scores,
 * and balance recommendations derived from the isolated demo dataset.
 */

import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, Users } from 'lucide-react';
import { EmptyState } from '../components/AsyncState';
import { AttentionRadarPanel } from '../components/AttentionRadarPanel';
import { HorizontalBarRow } from '../components/Charts';
import { formatOpenHours, getAvailableHelpers, hasValidHourPair } from '../utils/workload';
import type { AttentionSignal, TaskItem, TeamMember } from '../types';

interface TeamInsightsPageProps {
  teamMembers: TeamMember[];
  tasks: TaskItem[];
  attentionSignals: AttentionSignal[];
}

export const TeamInsightsPage: React.FC<TeamInsightsPageProps> = ({
  teamMembers,
  tasks,
  attentionSignals,
}) => {
  const membersWithCapacity = teamMembers.filter(hasValidHourPair);
  const hasCapacityData = membersWithCapacity.length > 0;
  const totalCapacity = membersWithCapacity.reduce((sum, m) => sum + m.capacityHours, 0);
  const totalAssigned = membersWithCapacity.reduce((sum, m) => sum + m.assignedHours, 0);
  const utilizationPct =
    hasCapacityData && totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : null;

  const membersWithFocus = teamMembers.filter(
    (m): m is TeamMember & { focusScore: number } =>
      typeof m.focusScore === 'number' && Number.isFinite(m.focusScore)
  );
  const avgFocus =
    membersWithFocus.length > 0
      ? Math.round(
          membersWithFocus.reduce((sum, m) => sum + m.focusScore, 0) / membersWithFocus.length
        )
      : null;

  const overloadedMembers = membersWithCapacity.filter((m) => m.assignedHours > m.capacityHours);
  const availableHelpers = getAvailableHelpers(teamMembers, 6);
  const overloadSignals = attentionSignals.filter((s) => s.ruleId === 'team-overload');

  if (teamMembers.length === 0) {
    return (
      <div className="card">
        <EmptyState
          title="No team members available"
          description="Refresh the workspace to reload team capacity and workload insights."
        />
      </div>
    );
  }

  return (
    <>
      <section className="grid-kpi">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active Team Members</span>
            <div className="kpi-icon" style={{ background: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}>
              <Users size={18} />
            </div>
          </div>
          <div className="kpi-value">{teamMembers.length}</div>
          <div className="kpi-meta">Demo workspace roster</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overall Capacity Used</span>
            <div className="kpi-icon" style={{ background: 'var(--color-info-soft)', color: 'var(--color-info)' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="kpi-value">{utilizationPct != null ? `${utilizationPct}%` : '—'}</div>
          <div className="kpi-meta">
            {hasCapacityData ? `${totalAssigned}h / ${totalCapacity}h planned` : 'Capacity not configured'}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Average Focus Score</span>
            <div className="kpi-icon" style={{ background: 'var(--color-success-soft)', color: 'var(--color-success)' }}>
              <Sparkles size={18} />
            </div>
          </div>
          <div className="kpi-value">{avgFocus != null ? avgFocus : '—'}</div>
          <div className="kpi-meta">
            {avgFocus != null ? 'Out of 100 (simulated metric)' : 'Not available'}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overloaded Alerts</span>
            <div className="kpi-icon" style={{ background: 'var(--color-danger-soft)', color: 'var(--color-danger)' }}>
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="kpi-value">{overloadedMembers.length}</div>
          <div className="kpi-meta">
            {overloadedMembers.length > 0 ? 'Exceeding 100% capacity' : 'Balanced workload'}
          </div>
        </div>
      </section>

      <section className="grid-main-aside">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Sprint Workload Distribution</h2>
              <p className="card-subtitle">Assigned hours vs. available weekly capacity</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {teamMembers.map((member) => {
              const memberHasCap = hasValidHourPair(member);
              const ratio = memberHasCap ? member.assignedHours / member.capacityHours : 0;
              const pct = memberHasCap ? Math.round(ratio * 100) : 0;
              const color = !memberHasCap
                ? 'var(--border-strong)'
                : ratio > 1
                ? 'var(--color-danger)'
                : ratio >= 0.85
                ? 'var(--color-warning)'
                : 'var(--color-success)';
              return (
                <HorizontalBarRow
                  key={member.id}
                  label={member.name}
                  sublabel={member.role}
                  valueLabel={
                    memberHasCap
                      ? `${member.assignedHours}h / ${member.capacityHours}h (${pct}%)`
                      : 'Capacity not configured'
                  }
                  percent={pct}
                  color={color}
                />
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={17} style={{ color: 'var(--accent-ai)' }} />
                Balance Recommendations
              </h2>
              <p className="card-subtitle">Rule-based demo insights</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {overloadedMembers.map((member) => {
              const helper = availableHelpers.find((h) => h.member.id !== member.id);
              return (
                <div
                  key={member.id}
                  style={{
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--color-danger-soft)',
                    border: '1px solid var(--color-danger-border)',
                    fontSize: '13px',
                  }}
                >
                  <strong style={{ color: 'var(--color-danger)', display: 'block', marginBottom: '4px' }}>
                    {member.name} is at {Math.round((member.assignedHours / member.capacityHours) * 100)}% capacity
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {helper
                      ? `Consider shifting 1 review item or pairing with ${helper.member.name} (${formatOpenHours(helper.openHours)} open capacity).`
                      : 'No team members currently have verified open capacity (≥6h) available for rebalancing.'}
                  </span>
                </div>
              );
            })}

            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-ai-soft)',
                border: '1px solid var(--accent-ai-border)',
                fontSize: '13px',
              }}
            >
              <strong style={{ color: 'var(--accent-ai)', display: 'block', marginBottom: '4px' }}>
                Healthy Sprint Momentum
              </strong>
              <span style={{ color: 'var(--text-secondary)' }}>
                {avgFocus != null
                  ? `The team averages ${avgFocus}/100 focus score with `
                  : 'Focus scores are unavailable; the team has '}
                {tasks.filter((t) => t.status === 'done').length} completed demo tasks in Sprint 14.
              </span>
            </div>
          </div>
        </div>
      </section>

      <AttentionRadarPanel
        signals={overloadSignals}
        teamMembers={teamMembers}
        title="Team Capacity Radar"
        subtitle="Advisory overload signals when assigned hours exceed available capacity"
        emptyDescription="No team members are currently exceeding available capacity hours."
      />

      <section className="grid-3">
        {teamMembers.map((member) => {
          const memberTasks = tasks.filter((t) => t.assigneeId === member.id);
          const doneCount = memberTasks.filter((t) => t.status === 'done').length;
          const badgeClass =
            member.availability === 'Overloaded'
              ? 'badge-danger'
              : member.availability === 'Busy'
              ? 'badge-warning'
              : member.availability === 'Available'
              ? 'badge-success'
              : 'badge-neutral';

          return (
            <div key={member.id} className="card card-interactive">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
                <div className="avatar avatar-lg" style={{ background: member.avatarColor }}>
                  {member.initials}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {member.name}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{member.role}</div>
                </div>
                <span className={`badge ${badgeClass}`}>{member.availability}</span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--border-subtle)',
                  textAlign: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 700 }}>{memberTasks.length}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Assigned</div>
                </div>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--color-success)' }}>
                    {doneCount}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Done</div>
                </div>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-primary)' }}>
                    {member.focusScore ?? '—'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Focus</div>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
};
