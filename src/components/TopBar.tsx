/**
 * TopBar.tsx
 * Sticky header displaying the active section title, the mandatory
 * "Demo Mode – Not Connected to Jira" badge, light/dark theme toggle,
 * and current demo user badge.
 */

import React from 'react';
import { Menu, Moon, RefreshCw, Sun } from 'lucide-react';
import type { DataSourceMode, IntegrationStatus, NavSection, ThemeMode } from '../types';

interface TopBarProps {
  activeSection: NavSection;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenMobileMenu: () => void;
  userName: string;
  userRole: string;
  uiMode: DataSourceMode;
  isLiveJira?: boolean;
  isJiraError?: boolean;
  integrationStatus: IntegrationStatus | null;
}

const SECTION_HEADERS: Record<NavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview',
    subtitle: 'Sprint health, delivery metrics, and AI highlights at a glance',
  },
  'my-tasks': {
    title: 'My Tasks',
    subtitle: 'Filter, track, and update tasks across list and board views',
  },
  'team-insights': {
    title: 'Team Insights',
    subtitle: 'Workload balance, capacity alerts, and focus metrics',
  },
  'ai-assistant': {
    title: 'AI Assistant',
    subtitle: 'Interactive local copilot (no paid APIs connected)',
  },
  reports: {
    title: 'Reports',
    subtitle: 'Sprint analytics, category breakdowns, and browser CSV export',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Appearance, preferences, and future Jira Cloud connection',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  theme,
  onToggleTheme,
  onRefresh,
  isRefreshing,
  onOpenMobileMenu,
  userName,
  userRole,
  uiMode,
  isLiveJira = false,
  isJiraError = false,
  integrationStatus,
}) => {
  const info = SECTION_HEADERS[activeSection];
  const isJiraPreview = uiMode === 'jira' && !isLiveJira && !isJiraError;
  const isJiraMode = isLiveJira || isJiraError || isJiraPreview;
  const projectKeySuffix = integrationStatus?.projectKey
    ? ` · ${integrationStatus.projectKey}`
    : '';
  const badgeLabel = isJiraError
    ? 'Jira Mode – Unavailable (Error)'
    : isLiveJira
    ? `Jira Read-Only Session${projectKeySuffix}`
    : isJiraPreview
    ? 'Jira Mode – Not Connected (Read-Only)'
    : integrationStatus?.label ?? 'Demo Mode – Not Connected to Jira';
  const badgeShort = isJiraError
    ? 'Jira (Error)'
    : isLiveJira
    ? 'Jira (Read-Only)'
    : isJiraPreview
    ? 'Jira (Read-Only)'
    : 'Demo Mode';
  const badgeExtra = isJiraError
    ? ' – Unavailable'
    : isLiveJira
    ? projectKeySuffix || ' – Active Session'
    : isJiraPreview
    ? ' – Not Connected'
    : ' – Not Connected to Jira';
  const badgeTitle = isJiraError
    ? 'Unable to load Jira project context safely. Demo Mode fallback is disabled.'
    : isLiveJira
    ? 'Viewing read-only Jira project data through the injected bridge. Demo sample data is disabled.'
    : isJiraPreview
    ? 'Previewing Read-Only Jira Mode. No Jira site, API call, or authentication is active.'
    : 'TaskPilot AI is running with isolated sample data and is not connected to Jira.';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="btn btn-secondary btn-icon mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>

        <div className="topbar-title-group">
          <h1 className="topbar-title">{info.title}</h1>
          <p className="topbar-subtitle">{info.subtitle}</p>
        </div>
      </div>

      <div className="topbar-right">
        <div
          className="demo-pill"
          role="status"
          aria-label={badgeLabel}
          title={badgeTitle}
          style={
            isJiraMode
              ? {
                  background: isJiraError
                    ? 'var(--color-danger-soft)'
                    : 'var(--bg-surface-hover)',
                  color: isJiraError ? 'var(--color-danger)' : 'var(--text-secondary)',
                  borderColor: isJiraError
                    ? 'var(--color-danger-border)'
                    : 'var(--border-strong)',
                }
              : undefined
          }
        >
          <span
            className="demo-pill-dot"
            aria-hidden="true"
            style={
              isJiraMode
                ? {
                    background: isJiraError
                      ? 'var(--color-danger)'
                      : isLiveJira
                      ? 'var(--color-success)'
                      : 'var(--text-muted)',
                    boxShadow: 'none',
                    animation: 'none',
                  }
                : undefined
            }
          />
          <span>
            {badgeShort}
            <span className="demo-pill-text-extra">{badgeExtra}</span>
          </span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={onRefresh}
          disabled={isRefreshing || isJiraPreview}
          title={
            isJiraPreview
              ? 'Refresh unavailable while Jira is not connected'
              : isJiraError
              ? 'Retry loading Jira project data'
              : isLiveJira
              ? 'Refresh Jira project data'
              : 'Refresh workspace data'
          }
          aria-label={
            isJiraPreview
              ? 'Refresh unavailable while Jira is not connected'
              : isJiraError
              ? 'Retry loading Jira project data'
              : isLiveJira
              ? 'Refresh Jira project data'
              : 'Refresh workspace data'
          }
        >
          <RefreshCw size={15} className={isRefreshing ? 'spin' : undefined} />
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>

        <div className="topbar-user">
          <div className="avatar avatar-sm" style={{ background: 'var(--accent-primary)' }}>
            {getInitials(userName)}
          </div>
          <div className="topbar-user-info">
            <div className="topbar-user-name">{userName}</div>
            <div className="topbar-user-role">{userRole}</div>
          </div>
        </div>
      </div>
    </header>
  );
};
