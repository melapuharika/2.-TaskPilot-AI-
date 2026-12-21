import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { TaskItem, TeamMember } from '../src/types/index.ts';

const SAMPLE_MEMBERS: TeamMember[] = [
  {
    id: 'tm-1',
    name: 'Asha Rao',
    initials: 'AR',
    role: 'Engineer',
    avatarColor: '#4f46e5',
    capacityHours: null,
    assignedHours: null,
    completedThisSprint: 0,
    activeTasks: 1,
    focusScore: null,
    availability: 'Unknown',
  },
];

const SAMPLE_TASKS: TaskItem[] = [
  {
    id: 't-1',
    key: 'ENG-101',
    title: 'Display read-only Jira issues safely',
    description: 'Ensure no editing actions render in read-only mode.',
    status: 'review',
    priority: 'high',
    assigneeId: 'tm-1',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-25',
    sprint: 'Sprint 14',
  },
  {
    id: 't-2',
    key: 'ENG-102',
    title: 'Unassigned backlog item',
    description: 'Verify Unassigned display persists in read-only mode.',
    status: 'todo',
    priority: 'low',
    assigneeId: null,
    category: 'Backend',
    storyPoints: null,
    dueDate: null,
    sprint: null,
  },
];

async function withMyTasksPage(
  fn: (MyTasksPage: React.ComponentType<Record<string, unknown>>) => void
) {
  const server = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const mod = await server.ssrLoadModule('/src/pages/MyTasksPage.tsx');
    fn(mod.MyTasksPage as React.ComponentType<Record<string, unknown>>);
  } finally {
    await server.close();
  }
}

test('MyTasksPage defaults to editable Demo Mode (preserving New Task and status dropdowns)', async () => {
  await withMyTasksPage((MyTasksPage) => {
    const html = renderToStaticMarkup(
      React.createElement(MyTasksPage, {
        tasks: SAMPLE_TASKS,
        teamMembers: SAMPLE_MEMBERS,
        onUpdateStatus: () => {},
        onAddTask: () => {},
      })
    );

    assert.match(html, />\s*New Task</);
    assert.match(html, /Status \(Editable\)/);
    assert.match(html, /aria-label="Change status for ENG-101"/);
    assert.match(html, /aria-label="Change status for ENG-102"/);
    assert.match(html, /demo tasks \(changes stay in local browser state only\)\./);
    assert.doesNotMatch(html, /aria-label="Read-only task view"/);
    assert.match(html, /ENG-101/);
    assert.match(html, /Unassigned/);
  });
});

test('MyTasksPage readOnly=true hides New Task and status editors while keeping view, search, and filters', async () => {
  await withMyTasksPage((MyTasksPage) => {
    const html = renderToStaticMarkup(
      React.createElement(MyTasksPage, {
        tasks: SAMPLE_TASKS,
        teamMembers: SAMPLE_MEMBERS,
        onUpdateStatus: () => {},
        onAddTask: () => {},
        readOnly: true,
      })
    );

    // Editing & creation controls must be absent
    assert.doesNotMatch(html, />\s*New Task</);
    assert.doesNotMatch(html, /Status \(Editable\)/);
    assert.doesNotMatch(html, /Change status for ENG-101/);
    assert.doesNotMatch(html, /Change status for ENG-102/);
    assert.doesNotMatch(html, /demo tasks \(changes stay in local browser state only\)\./);

    // Read-only badge, static status badges, viewing, search, and filters remain present
    assert.match(html, /aria-label="Read-only task view"/);
    assert.match(html, /Read-Only/);
    assert.match(html, /issues \(read-only view\)\./);
    assert.match(html, /<th>Status<\/th>/);
    assert.match(html, /In Review/);
    assert.match(html, /To Do/);
    assert.match(html, /aria-label="Search tasks"/);
    assert.match(html, /aria-label="Filter by status"/);
    assert.match(html, /aria-label="Filter by priority"/);
    assert.match(html, /ENG-101/);
    assert.match(html, /Display read-only Jira issues safely/);
    assert.match(html, /Unassigned/);
  });
});

test('MyTasksPage empty state hides New Task CTA when readOnly=true and keeps it when readOnly=false', async () => {
  await withMyTasksPage((MyTasksPage) => {
    const normalHtml = renderToStaticMarkup(
      React.createElement(MyTasksPage, {
        tasks: [],
        teamMembers: SAMPLE_MEMBERS,
        onUpdateStatus: () => {},
        onAddTask: () => {},
        readOnly: false,
      })
    );
    assert.match(normalHtml, /Create a new demo task or refresh to load sample tasks\./);
    assert.match(normalHtml, />\s*New Task</);

    const readOnlyHtml = renderToStaticMarkup(
      React.createElement(MyTasksPage, {
        tasks: [],
        teamMembers: SAMPLE_MEMBERS,
        onUpdateStatus: () => {},
        onAddTask: () => {},
        readOnly: true,
      })
    );
    assert.match(readOnlyHtml, /No issues are available in the current read-only view\./);
    assert.doesNotMatch(readOnlyHtml, />\s*New Task</);
  });
});
