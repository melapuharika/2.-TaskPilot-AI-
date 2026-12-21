/**
 * Sidebar.tsx
 * Left navigation panel with the 6 required TaskPilot AI sections,
 * brand mark, active task counter, and a visible Demo Mode notice.
 * Automatically collapses into a slide-out drawer on mobile screens.
 */

import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  Users,
  Sparkles,
  BarChart3,
  Settings,
  AlertCircle,
  Compass,
  Link2Off,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { DataSourceMode, NavSection } from '../types';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  openTasksCount: number;
  uiMode: DataSourceMode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'my-tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'team-insights', label: 'Team Insights', icon: Users },
  { id: 'ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  openTasksCount,
  uiMode,
  mobileOpen,
  onCloseMobile,
}) => {
  const isJiraPreview = uiMode === 'jira';

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (section: NavSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <Compass size={20} strokeWidth={2.2} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-name">TaskPilot AI</div>
            <div className="brand-tag">Phase 2 Prototype</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon mobile-menu-btn"
            style={{ marginLeft: 'auto' }}
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-nav-label">Workspace</div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => handleSelect(id)}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} />
                <span>{label}</span>
                {id === 'my-tasks' && !isJiraPreview && openTasksCount > 0 && (
                  <span className="nav-item-badge">{openTasksCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div
          className="sidebar-footer"
          style={
            isJiraPreview
              ? { borderColor: 'var(--border-strong)' }
              : undefined
          }
        >
          <div
            className="sidebar-footer-title"
            style={isJiraPreview ? { color: 'var(--text-secondary)' } : undefined}
          >
            {isJiraPreview ? <Link2Off size={14} /> : <AlertCircle size={14} />}
            <span>{isJiraPreview ? 'Jira Not Connected' : 'Demo Mode Active'}</span>
          </div>
          <p className="sidebar-footer-text">
            {isJiraPreview
              ? 'Read-only preview state. Live Jira Cloud integration is not connected yet.'
              : 'Not connected to Jira. Using local sample data with zero paid APIs or Forge registration.'}
          </p>
        </div>
      </aside>
    </>
  );
};
