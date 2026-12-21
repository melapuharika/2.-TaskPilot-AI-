import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForgeJiraClient,
  JIRA_FIELDS_PATH,
  JIRA_SEARCH_JQL_PATH,
  type ForgeRequestInit,
  type RequestJiraFn,
} from '../backend/src/forgeJiraClient.ts';
import { createResolverHandlers } from '../backend/src/resolverHandlers.ts';

const REF_DATE = '2026-12-20T12:00:00Z';

function makeOkJson(data: unknown, status = 200) {
  return {
    ok: true,
    status,
    json: async () => data,
  };
}

test('createForgeJiraClient validates injected requestJira function', () => {
  assert.throws(
    () => createForgeJiraClient(null as unknown as RequestJiraFn),
    TypeError
  );
});

test('forgeJiraClient calls GET /rest/api/3/field and POST /rest/api/3/search/jql with nextPageToken', async () => {
  const calls: Array<{ path: string; init: ForgeRequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const client = createForgeJiraClient(async (path, init) => {
      calls.push({ path, init });
      if (path === JIRA_FIELDS_PATH) {
        return makeOkJson([{ id: 'customfield_10016', name: 'Story Points' }]);
      }
      return makeOkJson({ issues: [], nextPageToken: 'page-2' });
    });

    const fieldsRes = await client.getFields();
    assert.equal(fieldsRes.ok, true);
    assert.equal(fieldsRes.status, 200);
    assert.deepEqual(fieldsRes.data, [{ id: 'customfield_10016', name: 'Story Points' }]);

    const searchWithoutToken = await client.searchIssues({
      jql: 'project = "ENG" ORDER BY updated DESC',
      maxResults: 25,
      fields: ['summary', 'status'],
    });
    assert.equal(searchWithoutToken.ok, true);

    const searchWithToken = await client.searchIssues({
      jql: 'project = "ENG" ORDER BY updated DESC',
      maxResults: 25,
      fields: ['summary', 'status'],
      nextPageToken: '  page-1  ',
    });
    assert.equal(searchWithToken.ok, true);

    assert.equal(calls.length, 3);
    assert.equal(calls[0].path, '/rest/api/3/field');
    assert.equal(calls[0].init.method, 'GET');

    assert.equal(calls[1].path, JIRA_SEARCH_JQL_PATH);
    assert.equal(calls[1].init.method, 'POST');
    const body1 = JSON.parse(calls[1].init.body ?? '{}') as Record<string, unknown>;
    assert.equal('nextPageToken' in body1, false);
    assert.equal(body1.maxResults, 25);

    const body2 = JSON.parse(calls[2].init.body ?? '{}') as Record<string, unknown>;
    assert.equal(body2.nextPageToken, 'page-1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('forgeJiraClient safely handles 204 empty and non-JSON responses without exposing bodies', async () => {
  const client = createForgeJiraClient(async (path) => {
    if (path === JIRA_FIELDS_PATH) {
      return {
        ok: true,
        status: 204,
        json: async () => {
          throw new SyntaxError('Unexpected end of JSON input');
        },
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('<html>Not JSON</html>');
      },
    };
  });

  const emptyRes = await client.getFields();
  assert.deepEqual(emptyRes, { ok: true, status: 204, data: null });

  const badJsonRes = await client.searchIssues({ jql: 'project = "ENG"', maxResults: 10, fields: ['summary'] });
  assert.deepEqual(badJsonRes, { ok: true, status: 200, data: null });
});

test('forgeJiraClient discards raw error response bodies on non-OK HTTP responses', async () => {
  let jsonCalledOnError = false;
  const client = createForgeJiraClient(async () => ({
    ok: false,
    status: 403,
    json: async () => {
      jsonCalledOnError = true;
      return { secret: 'INTERNAL_SECRET_DO_NOT_LEAK' };
    },
  }));

  const res = await client.getFields();
  assert.deepEqual(res, { ok: false, status: 403, data: null });
  assert.equal(jsonCalledOnError, false);
});

test('resolverHandlers.getDashboardData returns structured success envelope with pagination', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const client = createForgeJiraClient(async (path) => {
      if (path === JIRA_FIELDS_PATH) {
        return makeOkJson([{ id: 'customfield_10016', name: 'Story Points' }]);
      }
      return makeOkJson({
        nextPageToken: 'next-tok-2',
        issues: [
          {
            id: '1',
            key: 'APP-1',
            fields: {
              summary: 'Check resolver envelope',
              status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
              assignee: { accountId: 'u-1', displayName: 'Alex Morgan' },
              duedate: '2026-12-19',
              customfield_10016: 3,
            },
          },
        ],
      });
    });

    const handlers = createResolverHandlers(client, { referenceDate: REF_DATE });
    const result = await handlers.getDashboardData({
      payload: { projectKey: 'APP', limit: 10, nextPageToken: 'prev-tok-1' },
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.projectKey, 'APP');
      assert.equal(result.data.meta.readOnly, true);
      assert.equal(result.data.truncated, true);
      assert.equal(result.data.nextPageToken, 'next-tok-2');
      assert.equal(result.data.tasks.length, 1);
      assert.equal(result.data.teamMembers[0].capacityHours, null);
      assert.ok(result.data.attentionSignals.some((s) => s.ruleId === 'overdue'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resolverHandlers rejects invalid payload, project key, and pagination limits without calling Jira', async () => {
  let calls = 0;
  const client = createForgeJiraClient(async () => {
    calls += 1;
    return makeOkJson([]);
  });
  const handlers = createResolverHandlers(client, { referenceDate: REF_DATE });

  for (const req of [
    {},
    { payload: null },
    { payload: 'APP' },
    { payload: { projectKey: 'bad key!' } },
    { payload: { projectKey: 'APP', limit: 0 } },
    { payload: { projectKey: 'APP', limit: 101 } },
    { payload: { projectKey: 'APP', limit: 10, nextPageToken: 999 } },
  ]) {
    const result = await handlers.getDashboardData(req);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error.code, 'INVALID_INPUT');
    }
  }

  assert.equal(calls, 0);
});

test('resolverHandlers returns sanitized envelopes for 401, 403, 429, malformed data, and unexpected throws', async () => {
  // 401, 403, 429
  for (const [status, code] of [
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [429, 'RATE_LIMITED'],
  ] as const) {
    const client = createForgeJiraClient(async () => ({
      ok: false,
      status,
      json: async () => ({ token: 'SECRET_TOKEN' }),
    }));
    const handlers = createResolverHandlers(client, { referenceDate: REF_DATE });
    const result = await handlers.getDashboardData({ payload: { projectKey: 'SEC' } });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error.code, code);
      assert.equal(result.error.status, status);
      assert.ok(!result.error.message.includes('SECRET_TOKEN'));
    }
  }

  // Malformed non-JSON success body
  const malformedClient = createForgeJiraClient(async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError('SENSITIVE_HTML');
    },
  }));
  const malformedResult = await createResolverHandlers(malformedClient, {
    referenceDate: REF_DATE,
  }).getDashboardData({ payload: { projectKey: 'BAD' } });
  assert.equal(malformedResult.ok, false);
  if (!malformedResult.ok) {
    assert.equal(malformedResult.error.code, 'MALFORMED_RESPONSE');
    assert.ok(!malformedResult.error.message.includes('SENSITIVE_HTML'));
  }

  // Unexpected thrown exception
  const throwingClient = createForgeJiraClient(async () => {
    throw new Error('DATABASE_PASSWORD_LEAK');
  });
  const throwResult = await createResolverHandlers(throwingClient, {
    referenceDate: REF_DATE,
  }).getDashboardData({ payload: { projectKey: 'ERR' } });
  assert.equal(throwResult.ok, false);
  if (!throwResult.ok) {
    assert.equal(throwResult.error.code, 'UPSTREAM_ERROR');
    assert.ok(!throwResult.error.message.includes('DATABASE_PASSWORD_LEAK'));
    assert.equal(throwResult.error.message, 'An unexpected error occurred while reading Jira data.');
  }
});

test('forgeJiraClient rejects non-finite response.status values safely', async () => {
  for (const badStatus of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const client = createForgeJiraClient(async () => ({
      ok: true,
      status: badStatus,
      json: async () => ({ issues: [] }),
    }));

    const res = await client.getFields();
    assert.deepEqual(res, { ok: false, status: 0, data: null });

    const env = await createResolverHandlers(client, { referenceDate: REF_DATE }).getDashboardData({
      payload: { projectKey: 'STAT' },
    });
    assert.equal(env.ok, false);
    if (!env.ok) {
      assert.equal(env.error.code, 'UPSTREAM_ERROR');
      assert.equal(env.error.status, 0);
      assert.equal(Number.isFinite(env.error.status), true);
    }
  }
});
