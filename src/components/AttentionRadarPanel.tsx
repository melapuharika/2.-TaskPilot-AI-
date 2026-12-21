/**
 * AttentionRadarPanel.tsx
 * Displays advisory-only attention signals produced by src/services/attentionRadar.ts
 * through the async data layer. Never modifies task status, priority, or Jira data.
 */

import React from 'react';
import { Radar, ShieldCheck } from 'lucide-react';
import { EmptyState } from './AsyncState';
import type { AttentionRuleId, AttentionSignal, TeamMember } from '../types';

interface AttentionRadarPanelProps {
  signals: AttentionSignal[];
  teamMembers?: TeamMember[];
  title?: string;
  subtitle?: string;
  emptyDescription?: string;
}

const RULE_LABELS: Record<AttentionRuleId, string> = {
  overdue: 'Overdue',
  'approaching-deadline': 'Deadline Soon',
  stale: 'Stale',
  blocked: 'Blocked',
  'team-overload': 'Overload',
};

export const AttentionRadarPanel: React.FC<AttentionRadarPanelProps> = ({
  signals,
  teamMembers = [],
  title = 'Team Attention Radar',
  subtitle = 'Advisory signals from available data — never auto-changes tasks',
  emptyDescription = 'No overdue, approaching deadline, stale, blocked, or overload signals detected from the available data.',
}) => {
  const memberMap = new Map(teamMembers.map((m) => [m.id, m.name]));
  const highCount = signals.filter((s) => s.severity === 'high').length;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Radar size={17} style={{ color: 'var(--color-warning)' }} aria-hidden="true" />
            {title}
          </h2>
          <p className="card-subtitle">{subtitle}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="badge badge-neutral" title="Advisory only — read-only analysis">
            <ShieldCheck size={12} aria-hidden="true" /> Advisory Only
          </span>
          <span
            className={`badge ${
              signals.length === 0
                ? 'badge-success'
                : highCount > 0
                ? 'badge-danger'
                : 'badge-warning'
            }`}
          >
            {signals.length} {signals.length === 1 ? 'signal' : 'signals'}
          </span>
        </div>
      </div>

      {signals.length === 0 ? (
        <EmptyState
          compact
          title="No attention signals"
          description={emptyDescription}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {signals.map((signal) => {
            const affectedMember = signal.teamMemberId
              ? memberMap.get(signal.teamMemberId)
              : signal.assigneeId
              ? memberMap.get(signal.assigneeId)
              : undefined;

            return (
              <div
                key={signal.id}
                style={{
                  padding: '14px',
                  borderRadius: 'var(--radius-md)',
                  background:
                    signal.severity === 'high'
                      ? 'var(--color-danger-soft)'
                      : 'var(--color-warning-soft)',
                  border: `1px solid ${
                    signal.severity === 'high'
                      ? 'var(--color-danger-border)'
                      : 'var(--color-warning-border)'
                  }`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {signal.title}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span className="badge badge-neutral">{RULE_LABELS[signal.ruleId]}</span>
                    <span
                      className={`badge ${
                        signal.severity === 'high' ? 'badge-danger' : 'badge-warning'
                      }`}
                    >
                      {signal.severity === 'high' ? 'High' : 'Medium'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {signal.taskKey && (
                    <span>
                      Task: <strong className="mono">{signal.taskKey}</strong>
                    </span>
                  )}
                  {affectedMember && (
                    <span>
                      Member: <strong>{affectedMember}</strong>
                    </span>
                  )}
                </div>

                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {signal.explanation}
                </p>

                <p style={{ fontSize: '12px', color: 'var(--accent-primary)', fontWeight: 500 }}>
                  Recommended next step: {signal.recommendedStep}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
