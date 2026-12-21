import test from 'node:test';
import assert from 'node:assert/strict';
import { route, type Route } from '@forge/api';
import ResolverImport from '@forge/resolver';
import {
  createForgeEntry,
  GET_DASHBOARD_DATA_KEY,
} from '../backend/src/forgeEntry.ts';
import { handler as liveHandler } from '../src/index.ts';

const Resolver =
  typeof ResolverImport === 'function'
    ? ResolverImport
    : (ResolverImport as unknown as { default: typeof ResolverImport }).default;

function invokeRealResolver(
  fn: typeof liveHandler,
  functionKey: string,
  payload: unknown,
  context: unknown
) {
  return fn({
    call: { functionKey, payload },
    context: context as Parameters<typeof liveHandler>[0]['context'],
  });
}

test('live src/index.ts exports a real Forge Resolver handler function', () => {
  assert.equal(typeof liveHandler, 'function');
  assert.equal(GET_DASHBOARD_DATA_KEY, 'getDashboardData');
});

test('live handler fails closed with INVALID_CONTEXT for missing/malformed context', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const badContexts: Array<{ label: string; context: unknown }> = [
      { label: 'undefined context', context: undefined },
      { label: 'null context', context: null },
      { label: 'missing extension', context: {} },
      { label: 'missing project', context: { extension: {} } },
      { label: 'missing project key', context: { extension: { project: {} } } },
      { label: 'invalid project key', context: { extension: { project: { key: 'bad key!' } } } },
    ];

    for (const item of badContexts) {
      const result = (await invokeRealResolver(
        liveHandler,
        'getDashboardData',
        { projectKey: 'ENG' },
        item.context
      )) as { ok: boolean; error?: { code: string; message: string } };

      assert.equal(result.ok, false, `Expected failure for ${item.label}`);
      assert.equal(result.error?.code, 'INVALID_CONTEXT', `Expected INVALID_CONTEXT for ${item.label}`);
      assert.equal(
        result.error?.message.includes('bad key!'),
        false,
        'Error message must not echo untrusted project key'
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('live handler rejects mismatched projectKey and unknown write function keys', async () => {
  const mismatch = (await invokeRealResolver(
    liveHandler,
    'getDashboardData',
    { projectKey: 'OTHER' },
    { extension: { project: { key: 'ENG' } } }
  )) as { ok: boolean; error?: { code: string; message: string } };

  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error?.code, 'INVALID_INPUT');
  assert.equal(mismatch.error?.message.includes('OTHER'), false);

  await assert.rejects(
    () =>
      invokeRealResolver(
        liveHandler,
        'deleteIssue',
        { projectKey: 'ENG' },
        { extension: { project: { key: 'ENG' } } }
      ),
    /no definition for/i
  );
});

test('real @forge/resolver and @forge/api route objects route read-only requests and sanitize errors', async () => {
  const fieldsRoute = route`/rest/api/3/field`;
  const searchRoute = route`/rest/api/3/search/jql`;
  const realResolver = new Resolver();
  const seenCalls: Array<{ routeObj: Route; method: string }> = [];

  createForgeEntry<Route>({
    routes: {
      fields: fieldsRoute,
      searchJql: searchRoute,
    },
    dashboardOptions: { referenceDate: '2026-12-22T00:00:00Z' },
    createResolver: () => realResolver,
    requestJira: async (routeObj, init) => {
      seenCalls.push({ routeObj, method: init.method });
      if (routeObj === fieldsRoute) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'customfield_10016', name: 'Story Points' }],
        };
      }
      if (routeObj === searchRoute) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            isLast: true,
            issues: [
              {
                id: '101',
                key: 'ENG-101',
                fields: {
                  summary: 'Verified Forge route dispatch',
                  customfield_10016: 3,
                },
              },
            ],
          }),
        };
      }
      throw new Error('Unexpected route object!');
    },
  });

  const resolvedHandler = realResolver.getDefinitions();
  const okRes = (await invokeRealResolver(
    resolvedHandler,
    'getDashboardData',
    { limit: 10 },
    { extension: { project: { key: 'ENG' } } }
  )) as {
    ok: boolean;
    data: { projectKey: string; tasks: Array<{ key: string; storyPoints: number | null }> };
  };

  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.projectKey, 'ENG');
  assert.equal(okRes.data.tasks[0].key, 'ENG-101');
  assert.equal(okRes.data.tasks[0].storyPoints, 3);
  assert.equal(seenCalls.length, 2);
  assert.equal(seenCalls[0].routeObj, fieldsRoute);
  assert.equal(seenCalls[0].method, 'GET');
  assert.equal(seenCalls[1].routeObj, searchRoute);
  assert.equal(seenCalls[1].method, 'POST');

  // Verify unexpected transport error is sanitized by real Resolver pipeline
  const errorResolver = new Resolver();
  createForgeEntry<Route>({
    routes: { fields: fieldsRoute, searchJql: searchRoute },
    createResolver: () => errorResolver,
    requestJira: async () => {
      throw new Error('SENSITIVE_UPSTREAM_TOKEN_DETAIL');
    },
  });
  const errRes = (await invokeRealResolver(
    errorResolver.getDefinitions(),
    'getDashboardData',
    { projectKey: 'ENG' },
    { extension: { project: { key: 'ENG' } } }
  )) as { ok: boolean; error: { code: string; message: string } };

  assert.equal(errRes.ok, false);
  assert.equal(errRes.error.code, 'UPSTREAM_ERROR');
  assert.equal(errRes.error.message.includes('SENSITIVE_UPSTREAM_TOKEN_DETAIL'), false);
});
