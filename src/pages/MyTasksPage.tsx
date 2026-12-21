/**
 * MyTasksPage.tsx
 * Interactive task management view supporting:
 * - Search, status filter, and priority filter
 * - Switch between List Table and Kanban Board views
 * - Live local status updates & Add New Task modal (stored in browser memory only)
 * - Task details modal with AI note preview
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, List, Plus, Search, Sparkles, X } from 'lucide-react';
import { EmptyState } from '../components/AsyncState';
import { PriorityBadge, RiskBadge, StatusBadge } from '../components/StatusBadge';
import type { TaskItem, TaskPriority, TaskStatus, TeamMember } from '../types';

interface MyTasksPageProps {
  tasks: TaskItem[];
  teamMembers: TeamMember[];
  onUpdateStatus: (taskId: string, newStatus: TaskStatus) => void;
  onAddTask: (task: Omit<TaskItem, 'id' | 'key'>) => void;
  /** When true, hides/disables all task creation and status-editing controls. */
  readOnly?: boolean;
}

const COLUMNS: { id: TaskStatus; label: string; color: string }[] = [
  { id: 'todo', label: 'To Do', color: 'var(--border-strong)' },
  { id: 'in-progress', label: 'In Progress', color: 'var(--color-info)' },
  { id: 'review', label: 'In Review', color: 'var(--color-warning)' },
  { id: 'done', label: 'Done', color: 'var(--color-success)' },
];

export const MyTasksPage: React.FC<MyTasksPageProps> = ({
  tasks,
  teamMembers,
  onUpdateStatus,
  onAddTask,
  readOnly = false,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Refs used for basic modal focus restoration and initial focus on open.
  // Note: this is NOT a full focus trap or background inertness implementation.
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const newTitleInputRef = useRef<HTMLInputElement | null>(null);

  const restoreFocus = () => {
    const trigger = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (trigger && trigger.isConnected) {
      window.requestAnimationFrame(() => trigger.focus());
    }
  };

  const openTaskDetail = (task: TaskItem) => {
    lastTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedTask(task);
  };

  const closeTaskDetail = () => {
    setSelectedTask(null);
    restoreFocus();
  };

  const openAddModal = () => {
    if (readOnly) return;
    lastTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPointsError(null);
    setShowAddModal(true);
  };

  const closeAddModal = () => {
    setPointsError(null);
    setShowAddModal(false);
    restoreFocus();
  };

  // Close open modals with the Escape key and move initial focus inside.
  useEffect(() => {
    if (!selectedTask && !showAddModal) return;

    if (showAddModal) {
      window.requestAnimationFrame(() => newTitleInputRef.current?.focus());
    } else if (selectedTask) {
      window.requestAnimationFrame(() => detailDialogRef.current?.focus());
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showAddModal) {
        closeAddModal();
      } else if (selectedTask) {
        closeTaskDetail();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTask, showAddModal]);

  // Add-task form state
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newCategory, setNewCategory] = useState<TaskItem['category']>('Frontend');
  const [newAssigneeId, setNewAssigneeId] = useState(teamMembers[0]?.id ?? '');
  const [newDueDate, setNewDueDate] = useState('2026-12-28');
  const [newPoints, setNewPoints] = useState('3');
  const [pointsError, setPointsError] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(teamMembers.map((m) => [m.id, m])), [teamMembers]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesQuery =
        !q ||
        task.title.toLowerCase().includes(q) ||
        task.key.toLowerCase().includes(q) ||
        task.category.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || task.status === statusFilter;
      const matchesPriority = priorityFilter === 'all' || task.priority === priorityFilter;
      return matchesQuery && matchesStatus && matchesPriority;
    });
  }, [tasks, query, statusFilter, priorityFilter]);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!newTitle.trim()) return;

    const trimmedPoints = newPoints.trim();
    const parsedPoints = Number(trimmedPoints);
    if (
      !trimmedPoints ||
      !Number.isFinite(parsedPoints) ||
      parsedPoints <= 0 ||
      parsedPoints > 21
    ) {
      setPointsError('Enter a valid positive number between 1 and 21.');
      return;
    }

    setPointsError(null);
    onAddTask({
      title: newTitle.trim(),
      description: newDescription.trim() || 'Created locally inside Demo Mode prototype.',
      status: 'todo',
      priority: newPriority,
      assigneeId: newAssigneeId || null,
      category: newCategory,
      storyPoints: parsedPoints,
      dueDate: newDueDate || null,
      sprint: 'Sprint 14',
      aiRiskFlag: 'none',
    });
    setNewTitle('');
    setNewDescription('');
    setNewPriority('medium');
    setNewPoints('3');
    setShowAddModal(false);
    restoreFocus();
  };

  return (
    <>
      {/* Toolbar */}
      <div className="card" style={{ padding: '16px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', flex: 1 }}>
            <div style={{ position: 'relative', minWidth: '210px', flex: '1 1 220px', maxWidth: '320px' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: '36px' }}
                placeholder="Search key, title, category..."
                aria-label="Search tasks"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ width: 'auto', minWidth: '135px' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TaskStatus)}
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="todo">To Do</option>
              <option value="in-progress">In Progress</option>
              <option value="review">In Review</option>
              <option value="done">Done</option>
            </select>

            <select
              className="select"
              style={{ width: 'auto', minWidth: '135px' }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
              aria-label="Filter by priority"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="segmented" role="group" aria-label="Task view mode">
              <button
                type="button"
                className={`segmented-btn ${viewMode === 'list' ? 'active' : ''}`}
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
              >
                <List size={14} /> List
              </button>
              <button
                type="button"
                className={`segmented-btn ${viewMode === 'board' ? 'active' : ''}`}
                aria-pressed={viewMode === 'board'}
                onClick={() => setViewMode('board')}
              >
                <LayoutGrid size={14} /> Board
              </button>
            </div>

            {readOnly ? (
              <span
                className="badge badge-neutral"
                aria-label="Read-only task view"
                title="Task creation and status editing are disabled in read-only mode."
              >
                Read-Only
              </span>
            ) : (
              <button type="button" className="btn btn-primary" onClick={openAddModal}>
                <Plus size={16} /> New Task
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', paddingLeft: '4px' }}>
        Showing <strong style={{ color: 'var(--text-primary)' }}>{filteredTasks.length}</strong> of{' '}
        {readOnly
          ? `${tasks.length} issues (read-only view).`
          : `${tasks.length} demo tasks (changes stay in local browser state only).`}
      </div>

      {/* List View */}
      {viewMode === 'list' ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Task Title</th>
                  <th>Category</th>
                  <th>Assignee</th>
                  <th>{readOnly ? 'Status' : 'Status (Editable)'}</th>
                  <th>Priority</th>
                  <th>Pts</th>
                  <th>Due</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 0 }}>
                      <EmptyState
                        compact
                        title={tasks.length === 0 ? 'No tasks available' : 'No tasks match your filters'}
                        description={
                          tasks.length === 0
                            ? readOnly
                              ? 'No issues are available in the current read-only view.'
                              : 'Create a new demo task or refresh to load sample tasks.'
                            : 'Try clearing the search box or switching status/priority filters.'
                        }
                        actionLabel={
                          tasks.length === 0
                            ? readOnly
                              ? undefined
                              : 'New Task'
                            : 'Clear Filters'
                        }
                        onAction={
                          tasks.length === 0
                            ? readOnly
                              ? undefined
                              : openAddModal
                            : () => {
                                setQuery('');
                                setStatusFilter('all');
                                setPriorityFilter('all');
                              }
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const assignee = task.assigneeId ? memberMap.get(task.assigneeId) : undefined;
                    return (
                      <tr key={task.id}>
                        <td
                          className="mono"
                          style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
                        >
                          {task.key}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              textAlign: 'left',
                              fontWeight: 500,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {task.title}
                          </button>
                          {task.aiRiskFlag && task.aiRiskFlag !== 'none' && (
                            <div style={{ marginTop: '4px' }}>
                              <RiskBadge flag={task.aiRiskFlag} />
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">{task.category}</span>
                        </td>
                        <td>
                          {assignee ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div className="avatar avatar-sm" style={{ background: assignee.avatarColor }}>
                                {assignee.initials}
                              </div>
                              <span style={{ fontSize: '13px', whiteSpace: 'nowrap' }}>{assignee.name}</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Unassigned</span>
                          )}
                        </td>
                        <td>
                          {readOnly ? (
                            <StatusBadge status={task.status} />
                          ) : (
                            <select
                              className="select"
                              style={{ height: '30px', fontSize: '12px', width: '128px' }}
                              value={task.status}
                              onChange={(e) => {
                                if (readOnly) return;
                                onUpdateStatus(task.id, e.target.value as TaskStatus);
                              }}
                              aria-label={`Change status for ${task.key}`}
                            >
                              <option value="todo">To Do</option>
                              <option value="in-progress">In Progress</option>
                              <option value="review">In Review</option>
                              <option value="done">Done</option>
                            </select>
                          )}
                        </td>
                        <td>
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td style={{ fontWeight: 600, fontSize: '13px' }}>{task.storyPoints ?? '—'}</td>
                        <td style={{ fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {task.dueDate ?? '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Kanban Board View */
        <div className="kanban-grid">
          {COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id} className="kanban-column">
                <div className="kanban-column-header">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: col.color,
                      }}
                    />
                    {col.label}
                  </span>
                  <span className="badge badge-neutral">{colTasks.length}</span>
                </div>

                {colTasks.length === 0 ? (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '16px 8px', textAlign: 'center' }}>
                    No tasks
                  </div>
                ) : (
                  colTasks.map((task) => {
                    const assignee = task.assigneeId ? memberMap.get(task.assigneeId) : undefined;
                    return (
                      <div
                        key={task.id}
                        className="kanban-card"
                        onClick={() => openTaskDetail(task)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openTaskDetail(task);
                          }
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <span className="mono" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {task.key}
                          </span>
                          <PriorityBadge priority={task.priority} />
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                          {task.title}
                        </div>
                        {task.aiRiskFlag && task.aiRiskFlag !== 'none' && (
                          <div>
                            <RiskBadge flag={task.aiRiskFlag} />
                          </div>
                        )}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginTop: '4px',
                            paddingTop: '8px',
                            borderTop: '1px solid var(--border-subtle)',
                          }}
                        >
                          {assignee ? (
                            <div className="avatar avatar-sm" style={{ background: assignee.avatarColor }} title={assignee.name}>
                              {assignee.initials}
                            </div>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Unassigned</span>
                          )}
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {task.storyPoints != null ? `${task.storyPoints} pts` : 'No pts'} ·{' '}
                            {task.dueDate ? task.dueDate.slice(5) : 'No date'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="overlay" onClick={closeTaskDetail}>
          <div
            ref={detailDialogRef}
            tabIndex={-1}
            className="modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-detail-modal-title"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <span className="mono badge badge-neutral">{selectedTask.key}</span>
                  <StatusBadge status={selectedTask.status} />
                  <PriorityBadge priority={selectedTask.priority} />
                </div>
                <h2 id="task-detail-modal-title" style={{ fontSize: '18px', fontWeight: 700 }}>
                  {selectedTask.title}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={closeTaskDetail}
                aria-label="Close task details"
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginTop: '14px', lineHeight: 1.6 }}>
              {selectedTask.description}
            </p>

            {selectedTask.aiNote && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-ai-soft)',
                  border: '1px solid var(--accent-ai-border)',
                  fontSize: '13px',
                  color: 'var(--text-primary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-ai)', fontWeight: 600, marginBottom: '4px', fontSize: '12px' }}>
                  <Sparkles size={14} /> AI Demo Note
                </div>
                {selectedTask.aiNote}
              </div>
            )}

            <hr className="divider" />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px', fontSize: '13px' }}>
              <div>
                <span className="field-label">Assignee</span>
                <strong>
                  {selectedTask.assigneeId
                    ? memberMap.get(selectedTask.assigneeId)?.name ?? 'Unassigned'
                    : 'Unassigned'}
                </strong>
              </div>
              <div>
                <span className="field-label">Category</span>
                <strong>{selectedTask.category}</strong>
              </div>
              <div>
                <span className="field-label">Story Points</span>
                <strong>
                  {selectedTask.storyPoints != null ? `${selectedTask.storyPoints} pts` : 'Not estimated'}
                </strong>
              </div>
              <div>
                <span className="field-label">Due Date</span>
                <strong>{selectedTask.dueDate ?? 'Not set'}</strong>
              </div>
            </div>

            {readOnly ? (
              <div
                style={{
                  marginTop: '18px',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                }}
              >
                Read-only issue — status editing is disabled.
              </div>
            ) : (
              <div style={{ marginTop: '18px' }}>
                <label className="field-label" htmlFor="modal-status-select">
                  Update Status (Demo State)
                </label>
                <select
                  id="modal-status-select"
                  className="select"
                  value={selectedTask.status}
                  onChange={(e) => {
                    if (readOnly) return;
                    const next = e.target.value as TaskStatus;
                    onUpdateStatus(selectedTask.id, next);
                    setSelectedTask({ ...selectedTask, status: next });
                  }}
                >
                  <option value="todo">To Do</option>
                  <option value="in-progress">In Progress</option>
                  <option value="review">In Review</option>
                  <option value="done">Done</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Task Modal */}
      {!readOnly && showAddModal && (
        <div className="overlay" onClick={closeAddModal}>
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateTask}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-task-modal-title"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h2 id="add-task-modal-title" style={{ fontSize: '18px', fontWeight: 700 }}>
                  Create Demo Task
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Saved locally in your browser session (not synced to Jira).
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={closeAddModal}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="field-label" htmlFor="new-task-title">
                  Title *
                </label>
                <input
                  ref={newTitleInputRef}
                  id="new-task-title"
                  className="input"
                  required
                  placeholder="e.g., Add keyboard shortcut for search"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>

              <div>
                <label className="field-label" htmlFor="new-task-desc">
                  Description
                </label>
                <textarea
                  id="new-task-desc"
                  className="textarea"
                  placeholder="Short note about what needs to be done..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                <div>
                  <label className="field-label" htmlFor="new-task-priority">
                    Priority
                  </label>
                  <select
                    id="new-task-priority"
                    className="select"
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="field-label" htmlFor="new-task-category">
                    Category
                  </label>
                  <select
                    id="new-task-category"
                    className="select"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as TaskItem['category'])}
                  >
                    <option value="Frontend">Frontend</option>
                    <option value="Backend">Backend</option>
                    <option value="AI / ML">AI / ML</option>
                    <option value="Design">Design</option>
                    <option value="QA">QA</option>
                    <option value="DevOps">DevOps</option>
                  </select>
                </div>

                <div>
                  <label className="field-label" htmlFor="new-task-assignee">
                    Assignee
                  </label>
                  <select
                    id="new-task-assignee"
                    className="select"
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label" htmlFor="new-task-points">
                    Story Points *
                  </label>
                  <input
                    id="new-task-points"
                    type="number"
                    min={1}
                    max={21}
                    step="any"
                    required
                    className="input"
                    value={newPoints}
                    aria-invalid={pointsError ? true : undefined}
                    aria-describedby={pointsError ? 'new-task-points-error' : undefined}
                    onChange={(e) => {
                      setNewPoints(e.target.value);
                      if (pointsError) setPointsError(null);
                    }}
                  />
                  {pointsError && (
                    <div
                      id="new-task-points-error"
                      role="alert"
                      style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '4px' }}
                    >
                      {pointsError}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="field-label" htmlFor="new-task-due">
                  Due Date
                </label>
                <input
                  id="new-task-due"
                  type="date"
                  className="input"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button type="button" className="btn btn-secondary" onClick={closeAddModal}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Add Demo Task
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
