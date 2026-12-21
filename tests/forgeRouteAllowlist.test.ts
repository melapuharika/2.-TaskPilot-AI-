import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForgeJiraClient,
  JIRA_FIELDS_PATH,
  JIRA_SEARCH_JQL_PATH,
  type ForgeRequestInit,
} from '../backend/src/forgeJiraClient.ts';
import {
  APPROVED_JIRA_ROUTES,
  createAllowlistedRequestJira,
  resolveAllowedJiraRoute,
  type ForgeRouteTable,
} from '../backend/src/forgeRouteAllowlist.ts';
import { JiraServiceError } from '../backend/src/jiraClient.ts';

interface SentinelRoute {
  readonly __sentinel: string;
}

const TEST_ROUTES: ForgeRouteTable<SentinelRoute> = {
  fields: Object.freeze({ __sentinel: 'FORGE_ROUTE_FIELDS' }),
  searchJql: Object.freeze({ __sentinel: 'FORGE_ROUTE_SEARCH_JQL' }),
};

function makeOkResponse(data: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => data,
  };
}

test('accepts ONLY the two approved read-only Jira endpoint and method combinations', () => {
  assert.equal(APPROVED_JIRA_ROUTES.length, 2);

  const fields = resolveAllowedJiraRoute(JIRA_FIELDS_PATH, 'GET');
  assert.deepEqual(fields, {
    routeKey: 'fields',
    method: 'GET',
    path: '/rest/api/3/field',
  });

  const search = resolveAllowedJiraRoute(JIRA_SEARCH_JQL_PATH, 'POST');
  assert.deepEqual(search, {
    routeKey: 'searchJql',
    method: 'POST',
    path: '/rest/api/3/search/jql',
  });
});

test('rejects wrong and unsupported HTTP methods for approved paths', () => {
  const disallowed: Array<[string, string]> = [
    [JIRA_FIELDS_PATH, 'POST'],
    [JIRA_FIELDS_PATH, 'PUT'],
    [JIRA_FIELDS_PATH, 'PATCH'],
    [JIRA_FIELDS_PATH, 'DELETE'],
    [JIRA_FIELDS_PATH, 'HEAD'],
    [JIRA_FIELDS_PATH, 'OPTIONS'],
    [JIRA_FIELDS_PATH, 'get'],
    [JIRA_SEARCH_JQL_PATH, 'GET'],
    [JIRA_SEARCH_JQL_PATH, 'PUT'],
    [JIRA_SEARCH_JQL_PATH, 'PATCH'],
    [JIRA_SEARCH_JQL_PATH, 'DELETE'],
    [JIRA_SEARCH_JQL_PATH, 'post'],
  ];

  for (const [path, method] of disallowed) {
    assert.throws(
      () => resolveAllowedJiraRoute(path, method),
      (err: unknown) => {
        assert.ok(err instanceof JiraServiceError);
        assert.equal(err.code, 'INVALID_INPUT');
        return true;
      },
      `Expected rejection for ${method} ${path}`
    );
  }
});

test('rejects unknown paths, path variations, and write endpoints without echoing untrusted values', () => {
  const badRequests: Array<[string, string]> = [
    // Unknown / deprecated read paths
    ['/rest/api/3/search', 'GET'],
    ['/rest/api/3/search', 'POST'],
    ['/rest/api/3/myself', 'GET'],
    ['/rest/api/3/project/search', 'GET'],
    ['/rest/api/2/field', 'GET'],
    // Path variations
    ['/rest/api/3/field/', 'GET'],
    ['/rest/api/3/field?expand=all', 'GET'],
    ['/rest/api/3/field#top', 'GET'],
    [' /rest/api/3/field', 'GET'],
    ['/rest/api/3/field ', 'GET'],
    ['//rest/api/3/field', 'GET'],
    ['/rest/api/3/field/../issue', 'GET'],
    ['/rest/api/3/%66ield', 'GET'],
    ['/REST/API/3/field', 'GET'],
    ['/rest/api/3/search/jql/', 'POST'],
    ['/rest/api/3/search/jql?maxResults=10', 'POST'],
    [' /rest/api/3/search/jql', 'POST'],
    // Write endpoints
    ['/rest/api/3/issue', 'POST'],
    ['/rest/api/3/issue/SECRET-1', 'PUT'],
    ['/rest/api/3/issue/SECRET-1', 'DELETE'],
    ['/rest/api/3/issue/SECRET-1/transitions', 'POST'],
    ['/rest/api/3/issue/SECRET-1/comment', 'POST'],
    ['/rest/api/3/field', 'DELETE'],
  ];

  for (const [path, method] of badRequests) {
    assert.throws(
      () => resolveAllowedJiraRoute(path, method),
      (err: unknown) => {
        assert.ok(err instanceof JiraServiceError);
        assert.equal(err.code, 'INVALID_INPUT');
        assert.equal(err.message.includes('SECRET-1'), false);
        assert.equal(err.message.includes('?expand='), false);
        return true;
      },
      `Expected rejection for ${method} ${path}`
    );
  }
});

test('rejects malformed inputs and prototype keys cleanly', async () => {
  for (const [path, method] of [
    [null, 'GET'],
    [undefined, 'GET'],
    [123, 'GET'],
    [{}, 'GET'],
    [[JIRA_FIELDS_PATH], 'GET'],
    [JIRA_FIELDS_PATH, null],
    [JIRA_FIELDS_PATH, undefined],
    [JIRA_FIELDS_PATH, 42],
    ['__proto__', 'GET'],
    ['constructor', 'GET'],
    ['toString', 'POST'],
    ['', 'GET'],
    [JIRA_FIELDS_PATH, ''],
  ] as const) {
    assert.throws(
      () => resolveAllowedJiraRoute(path, method),
      (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
    );
  }

  let sendCalls = 0;
  const wrapped = createAllowlistedRequestJira(TEST_ROUTES, async () => {
    sendCalls += 1;
    return makeOkResponse({});
  });

  await assert.rejects(
    () => wrapped(JIRA_FIELDS_PATH, null as unknown as ForgeRequestInit),
    (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
  );
  await assert.rejects(
    () => wrapped('/rest/api/3/issue', { method: 'POST', body: '{}' }),
    (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
  );
  assert.equal(sendCalls, 0);
});

test('validates routes table and send function on creation', () => {
  assert.throws(
    () =>
      createAllowlistedRequestJira(
        {} as ForgeRouteTable<SentinelRoute>,
        async () => makeOkResponse({})
      ),
    TypeError
  );
  assert.throws(
    () =>
      createAllowlistedRequestJira(
        { fields: TEST_ROUTES.fields, searchJql: null as unknown as SentinelRoute },
        async () => makeOkResponse({})
      ),
    TypeError
  );
  assert.throws(
    () =>
      createAllowlistedRequestJira(
        TEST_ROUTES,
        null as unknown as (r: SentinelRoute, init: ForgeRequestInit) => Promise<ReturnType<typeof makeOkResponse>>
      ),
    TypeError
  );
});

test('forwards ONLY pre-built route objects through createForgeJiraClient with zero network calls', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const observed: Array<{ route: SentinelRoute; init: ForgeRequestInit }> = [];
    const requestJira = createAllowlistedRequestJira(TEST_ROUTES, async (routeObj, init) => {
      observed.push({ route: routeObj, init });
      if (routeObj === TEST_ROUTES.fields) {
        return makeOkResponse([{ id: 'customfield_10016', name: 'Story Points' }]);
      }
      return makeOkResponse({ issues: [], isLast: true });
    });

    const client = createForgeJiraClient(requestJira);
    const fieldsRes = await client.getFields();
    const searchRes = await client.searchIssues({
      jql: 'project = "ENG" ORDER BY updated DESC',
      maxResults: 10,
      fields: ['summary'],
    });

    assert.equal(fieldsRes.ok, true);
    assert.equal(searchRes.ok, true);
    assert.equal(observed.length, 2);

    // Exact reference equality proves raw path strings were NEVER passed downstream.
    assert.equal(observed[0].route, TEST_ROUTES.fields);
    assert.equal(observed[0].init.method, 'GET');
    assert.equal(observed[1].route, TEST_ROUTES.searchJql);
    assert.equal(observed[1].init.method, 'POST');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
