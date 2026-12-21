/**
 * SettingsPage.tsx
 * Controls local prototype settings (workspace name, user profile, theme,
 * notification preferences) and clearly shows the disconnected future Jira
 * Cloud integration card without registering Forge or accepting billing.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Link2Off, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { DataSourceMode, IntegrationStatus, WorkspaceSettings } from '../types';

interface SettingsPageProps {
  settings: WorkspaceSettings;
  uiMode: DataSourceMode;
  onSwitchUiMode: (mode: DataSourceMode) => void;
  modeSwitchDisabled?: boolean;
  isLiveJira?: boolean;
  isJiraError?: boolean;
  integrationStatus: IntegrationStatus;
  onUpdateSettings: (next: WorkspaceSettings) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  uiMode,
  onSwitchUiMode,
  modeSwitchDisabled = false,
  isLiveJira = false,
  isJiraError = false,
  integrationStatus,
  onUpdateSettings,
}) => {
  const isJiraSession = isLiveJira || isJiraError;
  const switcherDisabled = modeSwitchDisabled || isJiraSession;
  const [savedNotice, setSavedNotice] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      savedTimerRef.current = null;
    }, 3000);
  };

  const toggleNotification = (key: keyof WorkspaceSettings['notifications']) => {
    onUpdateSettings({
      ...settings,
      notifications: {
        ...settings.notifications,
        [key]: !settings.notifications[key],
      },
    });
  };

  return (
    <>
      <section className="grid-2">
        {/* Workspace & Profile */}
        <form className="card" onSubmit={handleSaveProfile}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Workspace Profile</h2>
              <p className="card-subtitle">Stored locally during this browser session</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="field-label" htmlFor="ws-name">
                Workspace Name
              </label>
              <input
                id="ws-name"
                className="input"
                value={settings.workspaceName}
                onChange={(e) => onUpdateSettings({ ...settings, workspaceName: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="ws-user">
                Display Name
              </label>
              <input
                id="ws-user"
                className="input"
                value={settings.userName}
                onChange={(e) => onUpdateSettings({ ...settings, userName: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="ws-role">
                Role Label
              </label>
              <input
                id="ws-role"
                className="input"
                value={settings.userRole}
                onChange={(e) => onUpdateSettings({ ...settings, userRole: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
              <button type="submit" className="btn btn-primary">
                Save Preferences
              </button>
              {savedNotice && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    color: 'var(--color-success)',
                    fontWeight: 500,
                  }}
                >
                  <CheckCircle2 size={15} /> Updated locally
                </span>
              )}
            </div>
          </div>
        </form>

        {/* Appearance & Notifications */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Appearance</h2>
                <p className="card-subtitle">Powered by CSS design tokens in tokens.css</p>
              </div>
            </div>

            <div className="segmented" role="group" aria-label="Theme selector">
              <button
                type="button"
                className={`segmented-btn ${settings.theme === 'light' ? 'active' : ''}`}
                aria-pressed={settings.theme === 'light'}
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
              >
                <Sun size={14} /> Light Theme
              </button>
              <button
                type="button"
                className={`segmented-btn ${settings.theme === 'dark' ? 'active' : ''}`}
                aria-pressed={settings.theme === 'dark'}
                onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
              >
                <Moon size={14} /> Dark Theme
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Bell size={16} /> Notification Preferences
                </h2>
                <p className="card-subtitle">Preview toggles (no emails sent in Demo Mode)</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {(
                [
                  ['dailyDigest', 'Daily standup summary', 'Morning overview of tasks and blockers'],
                  ['riskAlerts', 'Task risk alerts', 'Highlight tasks flagged at-risk or blocked'],
                  ['workloadWarnings', 'Workload imbalance warnings', 'Alert when capacity exceeds 100%'],
                  ['sprintSummary', 'Weekly sprint digest', 'End-of-week velocity and completion recap'],
                ] as const
              ).map(([key, title, desc]) => (
                <div
                  key={key}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>{title}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.notifications[key]}
                    className="switch"
                    onClick={() => toggleNotification(key)}
                    aria-label={title}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Data Source Mode & Future Jira Cloud Connection Card */}
      <section className="card" style={{ borderStyle: 'dashed', borderColor: 'var(--color-warning-border)' }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div
              className="kpi-icon"
              style={{ background: 'var(--color-warning-soft)', color: 'var(--color-warning)' }}
            >
              <Link2Off size={18} />
            </div>
            <div>
              <h2 className="card-title">Workspace Mode & Jira Cloud Integration</h2>
              <p className="card-subtitle">Status: {integrationStatus.label}</p>
            </div>
          </div>
          <span className="badge badge-warning">
            {isJiraError
              ? 'Jira Error · Fallback Disabled'
              : isLiveJira
              ? 'Jira Read-Only Session'
              : uiMode === 'demo'
              ? 'Demo Mode Active'
              : 'Not Connected · Read-Only'}
          </span>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <div className="field-label" style={{ marginBottom: '6px' }}>
            {isJiraSession
              ? 'Mode switching is disabled during a Jira project session'
              : 'Display Mode (Jira connection stays disabled until implemented)'}
          </div>
          <div className="segmented" role="group" aria-label="Workspace display mode">
            <button
              type="button"
              className={`segmented-btn ${!isJiraSession && uiMode === 'demo' ? 'active' : ''}`}
              aria-pressed={!isJiraSession && uiMode === 'demo'}
              disabled={switcherDisabled}
              onClick={() => {
                if (!switcherDisabled) onSwitchUiMode('demo');
              }}
            >
              Demo Mode (Sample Data)
            </button>
            <button
              type="button"
              className={`segmented-btn ${isJiraSession || uiMode === 'jira' ? 'active' : ''}`}
              aria-pressed={isJiraSession || uiMode === 'jira'}
              disabled={switcherDisabled}
              onClick={() => {
                if (!switcherDisabled) onSwitchUiMode('jira');
              }}
            >
              {isLiveJira
                ? 'Jira Mode (Read-Only Session)'
                : 'Jira Mode (Not Connected · Read-Only)'}
            </button>
          </div>
        </div>

        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: '72ch' }}>
          {isJiraError ? (
            <>
              Jira project data could not be loaded safely. TaskPilot AI will{' '}
              <strong>never fall back to Demo Mode sample data</strong> during a Jira session error.
            </>
          ) : isLiveJira ? (
            <>
              You are viewing a <strong>read-only Jira project session</strong>
              {integrationStatus.projectKey ? (
                <>
                  {' '}
                  for <strong>{integrationStatus.projectKey}</strong>
                </>
              ) : null}
              . Editing and Demo Mode switching are disabled so Jira data and sample data remain
              strictly separated.
            </>
          ) : uiMode === 'demo' ? (
            <>
              TaskPilot AI is running in <strong>Demo Mode</strong> with isolated local sample data.
              No Jira site is linked, no Forge app has been registered, no paid APIs are enabled,
              and no billing terms have been accepted.
            </>
          ) : (
            <>
              You are previewing the <strong>Read-Only Jira Mode</strong> empty state. Jira is{' '}
              <strong>not connected</strong> — no authentication, API requests, or writes are
              active, and sample Demo data is intentionally hidden so it is never mistaken for live
              Jira data.
            </>
          )}
        </p>

        <div
          style={{
            marginTop: '16px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '12px',
          }}
        >
          <div style={{ padding: '12px', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-subtle)' }}>
            <div className="field-label">Active Data Layer</div>
            <div className="mono" style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
              {isJiraError
                ? 'forgeBridge (Error · No Fallback)'
                : isLiveJira
                ? 'forgeBridge -> jiraDataSource (Read-Only)'
                : uiMode === 'demo'
                ? 'serviceFactory -> demoService'
                : 'jiraService (Not Connected)'}
            </div>
          </div>
          <div style={{ padding: '12px', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-subtle)' }}>
            <div className="field-label">Dataset Version</div>
            <div className="mono" style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
              {uiMode === 'demo' ? integrationStatus.datasetVersion ?? 'Not available' : 'None (disconnected)'}
            </div>
          </div>
          <div style={{ padding: '12px', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-subtle)' }}>
            <div className="field-label">Future Adapter Stub</div>
            <div className="mono" style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
              src/services/jiraService.ts
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', marginTop: '18px' }}>
          <button type="button" className="btn btn-secondary" disabled>
            Connect Jira Cloud (Future Step)
          </button>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              color: 'var(--text-muted)',
            }}
          >
            <ShieldCheck size={14} style={{ color: 'var(--color-success)' }} /> Read-only design · Zero credentials or paid APIs
          </span>
        </div>
      </section>
    </>
  );
};
