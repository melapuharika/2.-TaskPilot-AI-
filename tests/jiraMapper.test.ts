import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractExplicitBlockers,
  extractPlainTextFromAdf,
  mapJiraIssueToTask,
  mapJiraStatus,
  mapJiraUserToMemberSummary,
} from '../src/services/jiraMapper.ts';

test('maps Jira status categories accurately and maps review only with explicit name evidence', () => {
  assert.deepEqual(mapJiraStatus({ name: 'To Do', statusCategory: { key: 'new' } }), {
    status: 'todo',
    statusCategory: 'new',
    statusName: 'To Do',
  });
  assert.deepEqual(mapJiraStatus({ name: 'Doing', statusCategory: { key: 'indeterminate' } }), {
    status: 'in-progress',
    statusCategory: 'indeterminate',
    statusName: 'Doing',
  });
  assert.deepEqual(mapJiraStatus({ name: 'In Review', statusCategory: { key: 'indeterminate' } }), {
    status: 'review',
    statusCategory: 'indeterminate',
    statusName: 'In Review',
  });
  assert.deepEqual(mapJiraStatus({ name: 'Code Review', statusCategory: { key: 'indeterminate' } }), {
    status: 'review',
    statusCategory: 'indeterminate',
    statusName: 'Code Review',
  });
  assert.deepEqual(mapJiraStatus({ name: 'Released', statusCategory: { key: 'done' } }), {
    status: 'done',
    statusCategory: 'done',
    statusName: 'Released',
  });
  assert.deepEqual(mapJiraStatus(null), {
    status: 'todo',
    statusName: undefined,
  });
});

test('handles missing and null Jira fields safely without inventing unavailable data', () => {
  const mapped = mapJiraIssueToTask({ id: null, key: 'TP-900', fields: {} });

  assert.equal(mapped.id, 'TP-900');
  assert.equal(mapped.key, 'TP-900');
  assert.equal(mapped.title, 'Untitled Jira Issue');
  assert.equal(mapped.description, '');
  assert.equal(mapped.status, 'todo');
  assert.equal(mapped.priority, 'medium');
  assert.equal(mapped.assigneeId, null);
  assert.equal(mapped.storyPoints, null);
  assert.equal(mapped.dueDate, null);
  assert.equal(mapped.sprint, null);
  assert.equal(mapped.updatedAt, null);
  assert.equal(mapped.isBlocked, false);
  assert.deepEqual(mapped.blockerKeys, []);
  assert.equal(mapped.category, 'Uncategorized');
});

test('extracts readable plain text from ADF, plain strings, null, and malformed inputs', () => {
  const adfDoc = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'First line' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Second line' },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item A' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item B' }] }],
          },
        ],
      },
    ],
  };

  assert.equal(extractPlainTextFromAdf(adfDoc), 'First line\nSecond line\nItem A\nItem B');
  assert.equal(extractPlainTextFromAdf('  Plain text description  '), 'Plain text description');
  assert.equal(extractPlainTextFromAdf(null), '');
  assert.equal(extractPlainTextFromAdf(undefined), '');
  assert.equal(extractPlainTextFromAdf(12345), '');
  assert.equal(extractPlainTextFromAdf({ type: 'doc', content: 'not-an-array' }), '');
});

test('maps story points only when the configured field ID is provided and numeric', () => {
  const issue = {
    key: 'TP-42',
    fields: {
      summary: 'Estimate me',
      customfield_10016: 8,
      customfield_zero: 0,
      customfield_text: 'large',
    },
  };

  // Without configured field ID -> never guesses customfield_10016!
  assert.equal(mapJiraIssueToTask(issue).storyPoints, null);
  // With configured valid field -> maps numeric value (including 0)
  assert.equal(mapJiraIssueToTask(issue, { storyPointsFieldId: 'customfield_10016' }).storyPoints, 8);
  assert.equal(mapJiraIssueToTask(issue, { storyPointsFieldId: 'customfield_zero' }).storyPoints, 0);
  // Configured field missing or non-numeric -> null
  assert.equal(mapJiraIssueToTask(issue, { storyPointsFieldId: 'customfield_missing' }).storyPoints, null);
  assert.equal(mapJiraIssueToTask(issue, { storyPointsFieldId: 'customfield_text' }).storyPoints, null);
});

test('extracts explicit blockers from non-done issue links and flagged field only', () => {
  const fields = {
    summary: 'Blocked in text only?',
    issuelinks: [
      {
        type: { inward: 'is blocked by' },
        inwardIssue: {
          key: 'TP-10',
          fields: { status: { statusCategory: { key: 'indeterminate' } } },
        },
      },
      {
        type: { inward: 'is blocked by' },
        inwardIssue: {
          key: 'TP-DONE',
          fields: { status: { statusCategory: { key: 'done' } } },
        },
      },
      {
        type: { inward: 'relates to' },
        inwardIssue: {
          key: 'TP-REL',
          fields: { status: { statusCategory: { key: 'new' } } },
        },
      },
    ],
    customfield_flag: [{ value: 'Impediment' }],
  };

  assert.deepEqual(extractExplicitBlockers(fields), {
    isBlocked: true,
    blockerKeys: ['TP-10'],
  });
  assert.deepEqual(
    extractExplicitBlockers({ summary: 'blocked by TP-999' }, 'customfield_flag'),
    { isBlocked: false, blockerKeys: [] }
  );
  assert.deepEqual(
    extractExplicitBlockers({ customfield_flag: [{ value: 'Impediment' }] }, 'customfield_flag'),
    { isBlocked: true, blockerKeys: [] }
  );
});

test('maps full Jira issue fields and keeps Jira user capacity/focus null', () => {
  const task = mapJiraIssueToTask(
    {
      id: '10042',
      key: 'ENG-7',
      fields: {
        summary: 'Implement read-only search',
        description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read only.' }] }] },
        status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
        priority: { name: 'High' },
        assignee: { accountId: 'acc-123', displayName: 'Priya Nair' },
        duedate: '2026-12-22',
        updated: '2026-12-19T09:15:00.000Z',
        issuetype: { name: 'Story' },
        project: { key: 'ENG' },
        components: [{ name: 'Backend' }],
        labels: ['phase-3', 'read-only'],
        customfield_10016: 5,
      },
    },
    { storyPointsFieldId: 'customfield_10016', sprintName: 'Sprint 22' }
  );

  assert.equal(task.id, '10042');
  assert.equal(task.key, 'ENG-7');
  assert.equal(task.status, 'review');
  assert.equal(task.priority, 'high');
  assert.equal(task.assigneeId, 'acc-123');
  assert.equal(task.category, 'Backend');
  assert.equal(task.storyPoints, 5);
  assert.equal(task.dueDate, '2026-12-22');
  assert.equal(task.sprint, 'Sprint 22');
  assert.equal(task.projectKey, 'ENG');
  assert.deepEqual(task.labels, ['phase-3', 'read-only']);

  const member = mapJiraUserToMemberSummary({ accountId: 'acc-123', displayName: 'Priya Nair' });
  assert.deepEqual(member, {
    id: 'acc-123',
    name: 'Priya Nair',
    initials: 'PN',
    capacityHours: null,
    assignedHours: null,
    focusScore: null,
  });
});
