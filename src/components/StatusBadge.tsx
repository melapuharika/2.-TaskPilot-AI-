/**
 * StatusBadge.tsx
 * Reusable colored pill badges for task statuses, priorities, and AI risk flags.
 * Uses CSS classes from global.css so colors automatically adapt to dark mode.
 */

import React from 'react';
import type { TaskItem, TaskPriority, TaskStatus } from '../types';

const STATUS_META: Record<TaskStatus, { label: string; className: string }> = {
  todo: { label: 'To Do', className: 'badge-neutral' },
  'in-progress': { label: 'In Progress', className: 'badge-info' },
  review: { label: 'In Review', className: 'badge-warning' },
  done: { label: 'Done', className: 'badge-success' },
};

const PRIORITY_META: Record<TaskPriority, { label: string; className: string }> = {
  low: { label: 'Low', className: 'badge-neutral' },
  medium: { label: 'Medium', className: 'badge-info' },
  high: { label: 'High', className: 'badge-warning' },
  urgent: { label: 'Urgent', className: 'badge-danger' },
};

export const StatusBadge: React.FC<{ status: TaskStatus }> = ({ status }) => {
  const meta = STATUS_META[status];
  return (
    <span className={`badge ${meta.className}`}>
      <span className="badge-dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
};

export const PriorityBadge: React.FC<{ priority: TaskPriority }> = ({ priority }) => {
  const meta = PRIORITY_META[priority];
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
};

export const RiskBadge: React.FC<{ flag: TaskItem['aiRiskFlag'] }> = ({ flag }) => {
  if (!flag || flag === 'none') return null;
  if (flag === 'blocked') {
    return <span className="badge badge-danger">Blocked</span>;
  }
  return <span className="badge badge-warning">At Risk</span>;
};
