import test from 'node:test';
import assert from 'node:assert/strict';
import { getJiraDashboardData } from '../backend/src/dashboardService.ts';
import { JiraServiceError, type JiraClient, type JiraSearchRequest } from '../backend/src/jiraClient.ts';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  validatePageLimit,
  validateProjectKey,
} from '../backend/src/validation.ts';

const REF_DATE = '2026-12-20T12:00:00Z';

function makeMockClient(overrides: Partial<JiraClient> = {}): JiraClient {
  return {
    getFields: async () => ({
      ok: true,
      status: 200,
      data: [
        { id: 'customfield_10016', name: 'Story point estimate' },
        { id: 'customfield_10021', name: 'Flagged' },
      ],
    }),
    searchIssues: async () => ({
      ok: true,
      status: 200,
      data: { issues: [] },
    }),
    ...overrides,
  };
}

test('validates Jira project keys strictly and rejects injection attempts', () => {
  assert.equal(validateProjectKey('TP'), 'TP');
  assert.equal(validateProjectKey('  ENG_2  '), 'ENG_2');
  assert.equal(validateProjectKey('A1B2C3'), 'A1B2C3');

  for (const bad of ['', '   ', 'tp', '1BAD', 'TP; DROP TABLE', 'TP" OR 1=1', 'A B', 'A'.repeat(21), null, 123]) {
    assert.throws(
      () => validateProjectKey(bad),
      (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
    );
  }
});

test('validates pagination limits with safe defaults and max bounds', () => {
  assert.equal(validatePageLimit(undefined), DEFAULT_PAGE_LIMIT);
  assert.equal(validatePageLimit(null), DEFAULT_PAGE_LIMIT);
  assert.equal(validatePageLimit(1), 1);
  assert.equal(validatePageLimit(MAX_PAGE_LIMIT), 100);

  for (const bad of [0, -1, 1.5, 101, Number.NaN, Number.POSITIVE_INFINITY, '50']) {
    assert.throws(
      () => validatePageLimit(bad),
      (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
    );
  }
});

test('maps mocked Jira issues, discovers custom fields, runs Attention Radar, and keeps capacity null', async () => {
  let capturedRequest: JiraSearchRequest | null = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called in offline backend tests!');
  }) as typeof fetch;

  try {
    const client = makeMockClient({
      searchIssues: async (request) => {
        capturedRequest = request;
        return {
          ok: true,
          status: 200,
          data: {
            nextPageToken: 'tok-next-page',
            issues: [
              {
                id: '101',
                key: 'ENG-1',
                fields: {
                  summary: 'Implement read-only search',
                  description: {
                    type: 'doc',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Uses safe JQL.' }] }],
                  },
                  status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
                  priority: { name: 'High' },
                  assignee: { accountId: 'acc-1', displayName: 'Priya Nair' },
                  duedate: '2026-12-18', // 2 days overdue relative to 2026-12-20
                  updated: '2026-12-10T09:00:00Z', // 10 days stale
                  issuetype: { name: 'Story' },
                  components: [{ name: 'Backend' }],
                  customfield_10016: 5,
                  customfield_10021: [{ value: 'Impediment' }],
                },
              },
              {
                id: '102',
                key: 'ENG-2',
                fields: {
                  summary: 'Completed setup',
                  status: { name: 'Done', statusCategory: { key: 'done' } },
                  assignee: { accountId: 'acc-1', displayName: 'Priya Nair' },
                  duedate: '2026-12-15',
                  updated: '2026-12-15T09:00:00Z',
                  customfield_10016: 3,
                },
              },
            ],
          },
        };
      },
    });

    const result = await getJiraDashboardData(
      client,
      { projectKey: 'ENG', limit: 25 },
      { referenceDate: REF_DATE }
    );

    assert.ok(capturedRequest);
    const req = capturedRequest as JiraSearchRequest;
    assert.equal(req.jql, 'project = "ENG" ORDER BY updated DESC');
    assert.equal(req.maxResults, 25);
    assert.ok(req.fields.includes('customfield_10016'));
    assert.ok(req.fields.includes('customfield_10021'));

    assert.equal(result.projectKey, 'ENG');
    assert.equal(result.meta.mode, 'jira');
    assert.equal(result.meta.readOnly, true);
    assert.equal(result.truncated, true);
    assert.equal(result.nextPageToken, 'tok-next-page');
    assert.deepEqual(result.discoveredFields, {
      storyPointsFieldId: 'customfield_10016',
      flaggedFieldId: 'customfield_10021',
    });

    assert.equal(result.tasks.length, 2);
    assert.equal(result.tasks[0].description, 'Uses safe JQL.');
    assert.equal(result.tasks[0].storyPoints, 5);
    assert.equal(result.tasks[0].status, 'review');
    assert.equal(result.tasks[0].isBlocked, true);

    assert.equal(result.teamMembers.length, 1);
    assert.equal(result.teamMembers[0].name, 'Priya Nair');
    assert.equal(result.teamMembers[0].completedThisSprint, 1);
    assert.equal(result.teamMembers[0].activeTasks, 1);
    assert.equal(result.teamMembers[0].capacityHours, null);
    assert.equal(result.teamMembers[0].assignedHours, null);
    assert.equal(result.teamMembers[0].focusScore, null);
    assert.equal(result.teamMembers[0].availability, 'Unknown');

    // Attention Radar ran on ENG-1 (overdue + stale + blocked); ENG-2 (done) excluded; no fake overload!
    assert.ok(result.attentionSignals.some((s) => s.ruleId === 'overdue' && s.taskKey === 'ENG-1'));
    assert.ok(result.attentionSignals.some((s) => s.ruleId === 'stale' && s.taskKey === 'ENG-1'));
    assert.ok(result.attentionSignals.some((s) => s.ruleId === 'blocked' && s.taskKey === 'ENG-1'));
    assert.equal(result.attentionSignals.some((s) => s.taskKey === 'ENG-2'), false);
    assert.equal(result.attentionSignals.some((s) => s.ruleId === 'team-overload'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('handles empty issue results cleanly', async () => {
  const result = await getJiraDashboardData(
    makeMockClient(),
    { projectKey: 'EMPTY' },
    { referenceDate: REF_DATE }
  );

  assert.deepEqual(result.tasks, []);
  assert.deepEqual(result.teamMembers, []);
  assert.deepEqual(result.attentionSignals, []);
  assert.equal(result.nextPageToken, null);
  assert.equal(result.truncated, false);
  assert.equal(result.meta.requestedLimit, DEFAULT_PAGE_LIMIT);
});

test('handles missing Jira fields and absent Story Points field without inventing values', async () => {
  const client = makeMockClient({
    getFields: async () => ({ ok: true, status: 200, data: [{ id: 'summary', name: 'Summary' }] }),
    searchIssues: async () => ({
      ok: true,
      status: 200,
      data: {
        issues: [{ key: 'MIN-1', fields: {} }],
      },
    }),
  });

  const result = await getJiraDashboardData(client, { projectKey: 'MIN' }, { referenceDate: REF_DATE });

  assert.deepEqual(result.discoveredFields, {
    storyPointsFieldId: null,
    flaggedFieldId: null,
  });
  assert.equal(result.tasks[0].title, 'Untitled Jira Issue');
  assert.equal(result.tasks[0].dueDate, null);
  assert.equal(result.tasks[0].storyPoints, null);
  assert.equal(result.tasks[0].assigneeId, null);
  assert.deepEqual(result.teamMembers, []);
  assert.deepEqual(result.attentionSignals, []);
});

test('maps 401, 403, and 429 HTTP errors safely without leaking internal payloads', async () => {
  for (const [status, expectedCode] of [
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [429, 'RATE_LIMITED'],
  ] as const) {
    const client = makeMockClient({
      searchIssues: async () => ({
        ok: false,
        status,
        data: { secret: 'TOP_SECRET_INTERNAL_STACK_TRACE' },
      }),
    });

    await assert.rejects(
      () => getJiraDashboardData(client, { projectKey: 'SEC' }, { referenceDate: REF_DATE }),
      (err: unknown) => {
        assert.ok(err instanceof JiraServiceError);
        assert.equal(err.code, expectedCode);
        assert.equal(err.status, status);
        assert.ok(!err.message.includes('TOP_SECRET_INTERNAL_STACK_TRACE'));
        return true;
      }
    );
  }
});

test('rejects malformed field metadata and issue search responses safely', async () => {
  await assert.rejects(
    () =>
      getJiraDashboardData(
        makeMockClient({ getFields: async () => ({ ok: true, status: 200, data: { invalid: true } }) }),
        { projectKey: 'BAD' },
        { referenceDate: REF_DATE }
      ),
    (err: unknown) => err instanceof JiraServiceError && err.code === 'MALFORMED_RESPONSE'
  );

  await assert.rejects(
    () =>
      getJiraDashboardData(
        makeMockClient({ searchIssues: async () => ({ ok: true, status: 200, data: { issues: 'nope' } }) }),
        { projectKey: 'BAD' },
        { referenceDate: REF_DATE }
      ),
    (err: unknown) => err instanceof JiraServiceError && err.code === 'MALFORMED_RESPONSE'
  );

  await assert.rejects(
    () =>
      getJiraDashboardData(
        makeMockClient({ searchIssues: async () => ({ ok: true, status: 200, data: { issues: [null] } }) }),
        { projectKey: 'BAD' },
        { referenceDate: REF_DATE }
      ),
    (err: unknown) => err instanceof JiraServiceError && err.code === 'MALFORMED_RESPONSE'
  );
});

test('handles Jira isLast and nextPageToken pagination combinations without inventing tokens', async () => {
  const cases = [
    { data: { issues: [], isLast: true }, expectedTruncated: false, expectedToken: null },
    { data: { issues: [], isLast: true, nextPageToken: 'stale-tok' }, expectedTruncated: false, expectedToken: null },
    { data: { issues: [], isLast: false }, expectedTruncated: true, expectedToken: null },
    { data: { issues: [], isLast: false, nextPageToken: 'tok-2' }, expectedTruncated: true, expectedToken: 'tok-2' },
    { data: { issues: [], nextPageToken: 'tok-3' }, expectedTruncated: true, expectedToken: 'tok-3' },
  ];

  for (const testCase of cases) {
    const result = await getJiraDashboardData(
      makeMockClient({
        searchIssues: async () => ({ ok: true, status: 200, data: testCase.data }),
      }),
      { projectKey: 'PAGE' },
      { referenceDate: REF_DATE }
    );

    assert.equal(result.truncated, testCase.expectedTruncated);
    assert.equal(result.nextPageToken, testCase.expectedToken);
  }
});
