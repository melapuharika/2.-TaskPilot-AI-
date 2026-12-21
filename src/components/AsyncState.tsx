/**
 * AsyncState.tsx
 * Reusable UI states for async data loading, errors with Retry, and empty lists.
 * Keeps every dashboard page consistent with design tokens from tokens.css.
 */

import React from 'react';
import { AlertCircle, Inbox, Link2Off, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';

export const LoadingState: React.FC<{
  title?: string;
  description?: string;
}> = ({
  title = 'Loading workspace data...',
  description = 'Fetching tasks, team metrics, and reports from the active data source.',
}) => (
  <div
    className="card"
    role="status"
    aria-live="polite"
    style={{
      padding: '48px 24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      gap: '12px',
    }}
  >
    <div
      className="kpi-icon"
      style={{
        width: '44px',
        height: '44px',
        background: 'var(--accent-primary-soft)',
        color: 'var(--accent-primary)',
      }}
    >
      <Loader2 size={22} className="spin" aria-hidden="true" />
    </div>
    <h2 className="card-title">{title}</h2>
    <p className="card-subtitle" style={{ maxWidth: '420px', fontSize: '13px' }}>
      {description}
    </p>
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry: () => void;
}> = ({
  title = 'Unable to load workspace data',
  message,
  onRetry,
}) => (
  <div
    className="card"
    role="alert"
    style={{
      padding: '40px 24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      gap: '12px',
      borderColor: 'var(--color-danger-border)',
    }}
  >
    <div
      className="kpi-icon"
      style={{
        width: '44px',
        height: '44px',
        background: 'var(--color-danger-soft)',
        color: 'var(--color-danger)',
      }}
    >
      <AlertCircle size={22} aria-hidden="true" />
    </div>
    <h2 className="card-title">{title}</h2>
    <p className="card-subtitle" style={{ maxWidth: '460px', fontSize: '13px', color: 'var(--text-secondary)' }}>
      {message}
    </p>
    <button type="button" className="btn btn-primary" onClick={onRetry} style={{ marginTop: '4px' }}>
      <RefreshCw size={15} /> Retry
    </button>
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}> = ({ title, description, actionLabel, onAction, compact = false }) => (
  <div
    style={{
      padding: compact ? '24px 16px' : '40px 24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      gap: '8px',
      color: 'var(--text-muted)',
    }}
  >
    <Inbox size={compact ? 22 : 28} aria-hidden="true" style={{ opacity: 0.7 }} />
    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</div>
    <p style={{ fontSize: '12px', maxWidth: '380px', lineHeight: 1.5 }}>{description}</p>
    {actionLabel && onAction && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onAction} style={{ marginTop: '6px' }}>
        {actionLabel}
      </button>
    )}
  </div>
);

/**
 * Honest not-connected state shown when previewing Read-Only Jira Mode
 * before any live Jira Cloud / Forge connection exists.
 */
export const JiraNotConnectedState: React.FC<{
  sectionName: string;
  onSwitchToDemo: () => void;
  onOpenSettings?: () => void;
}> = ({ sectionName, onSwitchToDemo, onOpenSettings }) => (
  <div
    className="card"
    role="status"
    style={{
      padding: '44px 24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      gap: '12px',
      borderStyle: 'dashed',
      borderColor: 'var(--color-warning-border)',
    }}
  >
    <div
      className="kpi-icon"
      style={{
        width: '48px',
        height: '48px',
        background: 'var(--color-warning-soft)',
        color: 'var(--color-warning)',
      }}
    >
      <Link2Off size={22} aria-hidden="true" />
    </div>
    <span className="badge badge-warning">Jira Mode · Not Connected · Read-Only</span>
    <h2 className="card-title" style={{ fontSize: '18px' }}>
      {sectionName} is waiting for a Jira Cloud connection
    </h2>
    <p
      className="card-subtitle"
      style={{ maxWidth: '520px', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}
    >
      No live Jira site, authentication token, or Forge app is connected right now. Live Jira
      data is not available yet, and no sample Demo Mode data is shown as Jira data. When
      connected in a future phase, this view will be strictly read-only.
    </p>
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '12px',
        color: 'var(--text-muted)',
      }}
    >
      <ShieldAlert size={14} aria-hidden="true" /> No API requests or Jira writes are active
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '6px' }}>
      <button type="button" className="btn btn-primary" onClick={onSwitchToDemo}>
        Return to Demo Mode
      </button>
      {onOpenSettings && (
        <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
          View Connection Status
        </button>
      )}
    </div>
  </div>
);
