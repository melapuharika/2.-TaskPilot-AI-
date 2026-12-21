import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProjectKey } from '../backend/src/validation.ts';
import { JiraServiceError } from '../backend/src/jiraClient.ts';
import { createJiraDataSource } from '../src/services/jiraDataSource.ts';
import { createJiraResolverClient, JiraClientError } from '../src/services/jiraService.ts';
import {
  createProjectKeySelection,
  parseProjectKey,
  PROJECT_KEY_MAX_LENGTH,
  PROJECT_KEY_PATTERN,
} from '../src/utils/projectKey.ts';

test('accepts valid Jira project keys and preserves meaning without mutation', () => {
  assert.equal(PROJECT_KEY_MAX_LENGTH, 20);
  assert.equal(PROJECT_KEY_PATTERN.test('TP'), true);

  const validCases: Array<[string, string]> = [
    ['A', 'A'],
    ['TP', 'TP'],
    ['ENG_2', 'ENG_2'],
    ['A1B2C3', 'A1B2C3'],
    ['A'.repeat(20), 'A'.repeat(20)],
    ['  ENG_2  ', 'ENG_2'],
  ];

  for (const [raw, expected] of validCases) {
    const parsed = parseProjectKey(raw);
    assert.deepEqual(parsed, { ok: true, value: expected });

    const sel = createProjectKeySelection(raw);
    assert.equal(sel.ok, true);
    if (sel.ok) {
      assert.equal(Object.isFrozen(sel.selection), true);
      assert.deepEqual(sel.selection, { projectKey: expected, source: 'user-input' });
    }

    // Backend validation matches client validation identically
    assert.equal(validateProjectKey(raw), expected);
  }
});

test('rejects empty, whitespace, invalid chars, overly long, and unsafe values consistently', () => {
  const invalidCases: unknown[] = [
    '',
    '   ',
    '\t\n',
    'tp',
    'Eng',
    '1BAD',
    '_BAD',
    'A B',
    'TP\t1',
    'TP\n1',
    'TP-1',
    'TP; DROP TABLE',
    'TP" OR 1=1',
    '../ENG',
    'ENG<script>',
    'A'.repeat(21),
    'A'.repeat(100),
    null,
    undefined,
    123,
    {},
    ['TP'],
  ];

  for (const bad of invalidCases) {
    const parsed = parseProjectKey(bad);
    assert.equal(parsed.ok, false, `Expected parseProjectKey to reject ${JSON.stringify(bad)}`);
    if (!parsed.ok) {
      assert.equal(parsed.code, 'INVALID_INPUT');
      assert.equal(parsed.message.includes('DROP TABLE'), false);
      assert.equal(parsed.message.includes('<script>'), false);
    }

    const sel = createProjectKeySelection(bad);
    assert.equal(sel.ok, false);

    assert.throws(
      () => validateProjectKey(bad),
      (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT',
      `Expected backend validateProjectKey to reject ${JSON.stringify(bad)}`
    );
  }
});

test('invalid project keys never invoke the Jira resolver on client or DataSource adapter', async () => {
  let invokeCount = 0;
  const invoke = async () => {
    invokeCount += 1;
    return { ok: true, data: {} };
  };

  const client = createJiraResolverClient(invoke);
  for (const bad of ['', '   ', 'tp', 'A B', 'TP; DROP TABLE', 'A'.repeat(21)]) {
    await assert.rejects(
      () => client.getDashboardData({ projectKey: bad }),
      (err: unknown) => err instanceof JiraClientError && err.code === 'INVALID_INPUT'
    );
  }

  // Adapter also blocks invalid key before invoking AND never echoes raw unsafe string
  const unsafeKey = 'BAD"<script>';
  const adapter = createJiraDataSource({ projectKey: unsafeKey, invoke });
  const status = await adapter.getIntegrationStatus();
  const settings = await adapter.getInitialSettings();

  assert.equal(status.connected, false);
  assert.equal(status.projectKey, null);
  assert.equal(settings.workspaceName, 'Jira Workspace (Read-Only)');
  assert.equal(settings.workspaceName.includes('<script>'), false);

  await assert.rejects(
    () => adapter.getTasks(),
    (err: unknown) => err instanceof JiraClientError && err.code === 'INVALID_INPUT'
  );
  await assert.rejects(
    () => adapter.getTeamMembers(),
    (err: unknown) => err instanceof JiraClientError && err.code === 'INVALID_INPUT'
  );

  assert.equal(invokeCount, 0);
});
