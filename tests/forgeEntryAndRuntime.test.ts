import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import {
  createForgeEntry,
  GET_DASHBOARD_DATA_KEY,
  type ForgeResolverFn,
  type ForgeResolverInstanceLike,
} from '../backend/src/forgeEntry.ts';
import type { ForgeRouteTable } from '../backend/src/forgeRouteAllowlist.ts';

interface SentinelRoute {
  readonly key: 'fields' | 'searchJql';
}

const ROUTES: ForgeRouteTable<SentinelRoute> = {
  fields: Object.freeze({ key: 'fields' }),
  searchJql: Object.freeze({ key: 'searchJql' }),
};

function makeMockResolverFactory() {
  const registered = new Map<string, ForgeResolverFn>();
  const createResolver = (): ForgeResolverInstanceLike => ({
    define(key, fn) {
      registered.set(key, fn);
    },
    getDefinitions() {
      return { keys: Array.from(registered.keys()) };
    },
  });
  return { registered, createResolver };
}

test('createForgeEntry registers ONLY read-only getDashboardData handler', () => {
  const { registered, createResolver } = makeMockResolverFactory();
  const entry = createForgeEntry({
    routes: ROUTES,
    requestJira: async () => ({ ok: true, status: 200, json: async () => [] }),
    createResolver,
  });

  assert.deepEqual(Array.from(registered.keys()), [GET_DASHBOARD_DATA_KEY]);
  assert.deepEqual(entry.handler, { keys: ['getDashboardData'] });

  // Invalid factory input rejected safely
  assert.throws(
    () =>
      createForgeEntry({
        routes: ROUTES,
        requestJira: async () => ({ ok: true, status: 200, json: async () => [] }),
        createResolver: null as unknown as () => ForgeResolverInstanceLike,
      }),
    TypeError
  );
});

test('createForgeEntry scopes queries to jira:projectPage context and blocks mismatches', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    let transportCalls = 0;
    const { createResolver } = makeMockResolverFactory();
    const { getDashboardDataHandler } = createForgeEntry({
      routes: ROUTES,
      dashboardOptions: { referenceDate: '2026-12-21T12:00:00Z' },
      createResolver,
      requestJira: async (routeObj) => {
        transportCalls += 1;
        if (routeObj === ROUTES.fields) {
          return { ok: true, status: 200, json: async () => [] };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            isLast: true,
            issues: [
              { id: '1', key: 'ENG-1', fields: { summary: 'Scoped issue' } },
            ],
          }),
        };
      },
    });

    // 1. Payload omits projectKey -> safely uses host context key
    const fromContext = await getDashboardDataHandler({
      payload: { limit: 10 },
      context: { extension: { project: { key: 'ENG' } } },
    });
    assert.equal(fromContext.ok, true);
    if (fromContext.ok) {
      assert.equal(fromContext.data.projectKey, 'ENG');
      assert.equal(fromContext.data.tasks[0].key, 'ENG-1');
    }

    // 2. Matching payload and context -> succeeds
    const callsBeforeMatch = transportCalls;
    const matching = await getDashboardDataHandler({
      payload: { projectKey: '  ENG  ', limit: 10 },
      context: { extension: { project: { key: 'ENG' } } },
    });
    assert.equal(matching.ok, true);
    assert.equal(transportCalls, callsBeforeMatch + 2);

    // 3. Mismatched payload vs context -> rejected BEFORE transport
    const callsBeforeMismatch = transportCalls;
    const mismatch = await getDashboardDataHandler({
      payload: { projectKey: 'OTHER' },
      context: { extension: { project: { key: 'ENG' } } },
    });
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) {
      assert.equal(mismatch.error.code, 'INVALID_INPUT');
      assert.equal(mismatch.error.message.includes('OTHER'), false);
    }
    assert.equal(transportCalls, callsBeforeMismatch);

    // 4. Invalid context key -> rejected with INVALID_CONTEXT BEFORE transport
    const badContext = await getDashboardDataHandler({
      payload: { projectKey: 'ENG' },
      context: { extension: { project: { key: 'bad key!' } } },
    });
    assert.equal(badContext.ok, false);
    if (!badContext.ok) {
      assert.equal(badContext.error.code, 'INVALID_CONTEXT');
      assert.equal(badContext.error.message.includes('bad key!'), false);
    }
    assert.equal(transportCalls, callsBeforeMismatch);

    // 5. Missing, malformed, and incomplete contexts fail closed BEFORE transport
    const incompleteContexts: Array<{ label: string; context: unknown }> = [
      { label: 'undefined context', context: undefined },
      { label: 'null context', context: null },
      { label: 'primitive context', context: 'ENG' },
      { label: 'array context', context: [] },
      { label: 'missing extension', context: {} },
      { label: 'null extension', context: { extension: null } },
      { label: 'missing project', context: { extension: {} } },
      { label: 'null project', context: { extension: { project: null } } },
      { label: 'array project', context: { extension: { project: [] } } },
      { label: 'missing project key', context: { extension: { project: {} } } },
      { label: 'empty project key', context: { extension: { project: { key: '   ' } } } },
      { label: 'injection project key', context: { extension: { project: { key: 'ENG; DROP' } } } },
    ];

    for (const item of incompleteContexts) {
      const res = await getDashboardDataHandler({
        payload: { projectKey: 'ENG' },
        context: item.context,
      });
      assert.equal(res.ok, false, `Expected failure for ${item.label}`);
      if (!res.ok) {
        assert.equal(
          res.error.code,
          'INVALID_CONTEXT',
          `Expected INVALID_CONTEXT for ${item.label}`
        );
        assert.equal(res.error.message.includes('DROP'), false);
      }
      assert.equal(
        transportCalls,
        callsBeforeMismatch,
        `Expected 0 transport calls for ${item.label}`
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manifest.yml stays read-only, uses nodejs26.x + manual@2026, and has a valid registered app.id', () => {
  const manifest = fs.readFileSync('manifest.yml', 'utf8');

  assert.match(manifest, /jira:projectPage:/);
  assert.match(manifest, /handler:\s*index\.handler/);
  assert.match(manifest, /path:\s*dist/);
  assert.match(manifest, /bundler:\s*manual@2026/);
  assert.match(manifest, /path:\s*backend\/dist/);
  assert.match(manifest, /name:\s*nodejs26\.x/);
  assert.match(manifest, /-\s*read:jira-work/);
  assert.match(manifest, /^\s+id:\s*ari:cloud:ecosystem::app\/[0-9a-f-]+$/im);

  assert.doesNotMatch(manifest, /write:jira-work/);
  assert.doesNotMatch(manifest, /storage:/);
});

test('App renders safely in standalone Demo Mode without Forge packages', async () => {
  const server = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const mod = await server.ssrLoadModule('/src/App.tsx');
    const App = mod.App as React.ComponentType<Record<string, unknown>>;
    const html = renderToStaticMarkup(React.createElement(App));

    assert.match(html, /TaskPilot AI/);
    assert.match(html, /Demo Mode – Not Connected to Jira/);
    assert.match(html, /Loading workspace data/);
  } finally {
    await server.close();
  }
});
