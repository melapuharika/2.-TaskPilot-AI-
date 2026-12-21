import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForgeJiraClient,
  JIRA_FIELDS_PATH,
  JIRA_SEARCH_JQL_PATH,
  type ForgeRequestInit,
} from '../backend/src/forgeJiraClient.ts';
import {
  createAllowlistedRequestJira,
  type ForgeRouteTable,
} from '../backend/src/forgeRouteAllowlist.ts';
import { JiraServiceError } from '../backend/src/jiraClient.ts';
import { createResolverHandlers } from '../backend/src/resolverHandlers.ts';
import { demoService } from '../src/services/demoService.ts';
import { createJiraDataSource } from '../src/services/jiraDataSource.ts';
import {
  createJiraResolverClient,
  isJiraConnected,
  JiraClientError,
} from '../src/services/jiraService.ts';
import {
  getActiveDataSourceMode,
  getDataSource,
  getIntegrationStatusForMode,
} from '../src/services/serviceFactory.ts';

const REF_DATE = '2026-12-21T12:00:00Z';

interface SentinelRoute {
  readonly id: 'fields' | 'searchJql';
}

const ROUTES: ForgeRouteTable<SentinelRoute> = {
  fields: Object.freeze({ id: 'fields' }),
  searchJql: Object.freeze({ id: 'searchJql' }),
};

type TransportFn = (
  routeObj: SentinelRoute,
  init: ForgeRequestInit
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

function buildSixLayerStack(options: {
  projectKey: string;
  limit?: number;
  nextPageToken?: string;
  transport: TransportFn;
}) {
  let invokeCalls = 0;

  const allowlistedRequestJira = createAllowlistedRequestJira(ROUTES, options.transport);
  const forgeJiraClient = createForgeJiraClient(allowlistedRequestJira);
  const resolverHandlers = createResolverHandlers(forgeJiraClient, {
    referenceDate: REF_DATE,
  });

  const invoke = async (functionKey: string, payload?: Record<string, unknown>) => {
    invokeCalls += 1;
    assert.equal(functionKey, 'getDashboardData');
    return resolverHandlers.getDashboardData({ payload });
  };

  const resolverClient = createJiraResolverClient(invoke);
  const dataSource = createJiraDataSource({
    invoke,
    projectKey: options.projectKey,
    limit: options.limit,
    nextPageToken: options.nextPageToken,
  });

  return {
    allowlistedRequestJira,
    resolverClient,
    dataSource,
    getInvokeCalls: () => invokeCalls,
  };
}

function withNetworkDisabled<T>(fn: () => Promise<T>): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Real network fetch must NEVER be called in offline tests!');
  }) as typeof fetch;

  return fn().finally(() => {
    globalThis.fetch = originalFetch;
  });
}

test('1 & 8. full 6-layer chain returns normalized tasks/members without fabricating metrics', async () => {
  await withNetworkDisabled(async () => {
    const transportLog: Array<{ route: SentinelRoute; init: ForgeRequestInit }> = [];

    const stack = buildSixLayerStack({
      projectKey: 'ENG',
      limit: 25,
      transport: async (routeObj, init) => {
        transportLog.push({ route: routeObj, init });
        if (routeObj === ROUTES.fields) {
          return {
            ok: true,
            status: 200,
            json: async () => [
              { id: 'customfield_10016', name: 'Story Points' },
              { id: 'customfield_10021', name: 'Flagged' },
            ],
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            isLast: true,
            issues: [
              {
                id: '101',
                key: 'ENG-1',
                fields: {
                  summary: 'Offline full-chain Jira task',
                  description: {
                    type: 'doc',
                    version: 1,
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Read-only ADF body' }],
                      },
                    ],
                  },
                  status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                  priority: { name: 'High' },
                  assignee: { accountId: 'acct-1', displayName: 'Asha Rao' },
                  duedate: '2026-12-20',
                  updated: '2026-12-10T10:00:00Z',
                  customfield_10016: 5,
                  customfield_10021: [{ value: 'Impediment' }],
                },
              },
            ],
          }),
        };
      },
    });

    const [tasks, teamMembers, velocity, activity, insights, reports] = await Promise.all([
      stack.dataSource.getTasks(),
      stack.dataSource.getTeamMembers(),
      stack.dataSource.getVelocity(),
      stack.dataSource.getActivity(),
      stack.dataSource.getAIInsights(),
      stack.dataSource.getReports(),
    ]);

    // Concurrent getTasks + getTeamMembers coalesced to one resolver call
    assert.equal(stack.getInvokeCalls(), 1);
    assert.equal(transportLog.length, 2);
    assert.equal(transportLog[0].route, ROUTES.fields);
    assert.equal(transportLog[0].init.method, 'GET');
    assert.equal(transportLog[1].route, ROUTES.searchJql);
    assert.equal(transportLog[1].init.method, 'POST');

    const sentBody = JSON.parse(transportLog[1].init.body ?? '{}') as {
      jql: string;
      maxResults: number;
      fields: string[];
    };
    assert.equal(sentBody.jql, 'project = "ENG" ORDER BY updated DESC');
    assert.equal(sentBody.maxResults, 25);
    assert.ok(sentBody.fields.includes('customfield_10016'));
    assert.ok(sentBody.fields.includes('customfield_10021'));

    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].key, 'ENG-1');
    assert.equal(tasks[0].description, 'Read-only ADF body');
    assert.equal(tasks[0].storyPoints, 5);
    assert.equal(tasks[0].isBlocked, true);

    assert.equal(teamMembers.length, 1);
    assert.equal(teamMembers[0].name, 'Asha Rao');
    assert.equal(teamMembers[0].capacityHours, null);
    assert.equal(teamMembers[0].assignedHours, null);
    assert.equal(teamMembers[0].focusScore, null);
    assert.equal(teamMembers[0].availability, 'Unknown');

    // Unavailable metrics remain strictly empty
    assert.deepEqual(velocity, []);
    assert.deepEqual(activity, []);
    assert.deepEqual(insights, []);
    assert.deepEqual(reports, []);

    const signals = await stack.dataSource.getAttentionSignals(tasks, teamMembers, REF_DATE);
    assert.ok(signals.some((s) => s.ruleId === 'overdue' && s.taskKey === 'ENG-1'));
    assert.ok(signals.some((s) => s.ruleId === 'blocked' && s.taskKey === 'ENG-1'));
    assert.ok(signals.some((s) => s.ruleId === 'stale' && s.taskKey === 'ENG-1'));

    // Status stays honestly disconnected even after mocked data loads
    const status = await stack.dataSource.getIntegrationStatus();
    assert.equal(status.connected, false);
    assert.equal(status.mode, 'jira');
    assert.equal(status.projectKey, 'ENG');
    const reportReply = await stack.dataSource.generateAssistantReply(
      'Generate daily standup and progress report',
      tasks,
      teamMembers
    );
    assert.match(reportReply.text, /Jira Mode – Not Connected \(No Live Data\)/);
    assert.doesNotMatch(reportReply.text, /Jira Cloud \(Read-Only\)/);
  });
});

test('2. invalid project key is rejected before invoke or any Jira transport request', async () => {
  await withNetworkDisabled(async () => {
    let transportCalls = 0;
    const stack = buildSixLayerStack({
      projectKey: 'bad key; DROP TABLE',
      transport: async () => {
        transportCalls += 1;
        return { ok: true, status: 200, json: async () => [] };
      },
    });

    await assert.rejects(
      () => stack.dataSource.getTasks(),
      (err: unknown) => err instanceof JiraClientError && err.code === 'INVALID_INPUT'
    );
    assert.equal(stack.getInvokeCalls(), 0);
    assert.equal(transportCalls, 0);
  });
});

test('3, 4 & 9. unknown routes, wrong methods, and write endpoints never reach transport', async () => {
  await withNetworkDisabled(async () => {
    let transportCalls = 0;
    const stack = buildSixLayerStack({
      projectKey: 'ENG',
      transport: async () => {
        transportCalls += 1;
        return { ok: true, status: 200, json: async () => [] };
      },
    });

    const blockedCalls: Array<[string, ForgeRequestInit]> = [
      ['/rest/api/3/search', { method: 'POST', body: '{}' }],
      ['/rest/api/3/myself', { method: 'GET' }],
      [JIRA_FIELDS_PATH, { method: 'POST' }],
      [JIRA_SEARCH_JQL_PATH, { method: 'GET' }],
      ['/rest/api/3/issue', { method: 'POST', body: '{}' }],
      ['/rest/api/3/issue/ENG-1', { method: 'PUT', body: '{}' }] as unknown as [string, ForgeRequestInit],
      ['/rest/api/3/issue/ENG-1', { method: 'DELETE' }] as unknown as [string, ForgeRequestInit],
      ['/rest/api/3/issue/ENG-1/transitions', { method: 'POST', body: '{}' }],
    ];

    for (const [path, init] of blockedCalls) {
      await assert.rejects(
        () => stack.allowlistedRequestJira(path, init),
        (err: unknown) => err instanceof JiraServiceError && err.code === 'INVALID_INPUT'
      );
    }

    assert.equal(transportCalls, 0);

    // Adapter itself exposes zero write methods and is frozen
    assert.equal(Object.isFrozen(stack.dataSource), true);
    for (const writeMethod of [
      'addTask',
      'createTask',
      'updateTask',
      'updateTaskStatus',
      'deleteTask',
      'transitionIssue',
      'addComment',
    ]) {
      assert.equal(writeMethod in stack.dataSource, false);
    }
  });
});

test('5. HTTP 401, 403, and 429 errors are safely handled and sanitized end-to-end', async () => {
  await withNetworkDisabled(async () => {
    const cases = [
      [401, 'UNAUTHORIZED'],
      [403, 'FORBIDDEN'],
      [429, 'RATE_LIMITED'],
    ] as const;

    for (const [status, expectedCode] of cases) {
      let bodyReadOnError = false;
      const stack = buildSixLayerStack({
        projectKey: 'SEC',
        transport: async () => ({
          ok: false,
          status,
          json: async () => {
            bodyReadOnError = true;
            return { errorMessages: ['SENSITIVE_INTERNAL_DETAIL'] };
          },
        }),
      });

      await assert.rejects(
        () => stack.dataSource.getTasks(),
        (err: unknown) => {
          assert.ok(err instanceof JiraClientError);
          assert.equal(err.code, expectedCode);
          assert.equal(err.status, status);
          assert.equal(err.message.includes('SENSITIVE_INTERNAL_DETAIL'), false);
          return true;
        }
      );
      assert.equal(bodyReadOnError, false);
    }
  });
});

test('6. malformed Jira responses are safely rejected end-to-end', async () => {
  await withNetworkDisabled(async () => {
    // Non-array field metadata
    const badFieldsStack = buildSixLayerStack({
      projectKey: 'BAD',
      transport: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ notAnArray: true }),
      }),
    });

    await assert.rejects(
      () => badFieldsStack.dataSource.getTasks(),
      (err: unknown) => err instanceof JiraClientError && err.code === 'MALFORMED_RESPONSE'
    );

    // Invalid search response missing issues array
    const badSearchStack = buildSixLayerStack({
      projectKey: 'BAD',
      transport: async (routeObj) => {
        if (routeObj === ROUTES.fields) {
          return { ok: true, status: 200, json: async () => [] };
        }
        return { ok: true, status: 200, json: async () => ({ broken: 'payload' }) };
      },
    });

    await assert.rejects(
      () => badSearchStack.dataSource.getTasks(),
      (err: unknown) => err instanceof JiraClientError && err.code === 'MALFORMED_RESPONSE'
    );
  });
});

test('7. pagination metadata and nextPageToken propagate cleanly across all 6 layers', async () => {
  await withNetworkDisabled(async () => {
    const receivedBodies: Array<Record<string, unknown>> = [];

    const stack = buildSixLayerStack({
      projectKey: 'PAG',
      limit: 2,
      transport: async (routeObj, init) => {
        if (routeObj === ROUTES.fields) {
          return { ok: true, status: 200, json: async () => [] };
        }
        const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
        receivedBodies.push(body);

        if (!body.nextPageToken) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              isLast: false,
              nextPageToken: 'tok-page-2',
              issues: [{ id: '1', key: 'PAG-1', fields: { summary: 'Page 1 item' } }],
            }),
          };
        }

        return {
          ok: true,
          status: 200,
          json: async () => ({
            isLast: true,
            nextPageToken: 'should-be-suppressed',
            issues: [{ id: '2', key: 'PAG-2', fields: { summary: 'Page 2 item' } }],
          }),
        };
      },
    });

    const page1 = await stack.resolverClient.getDashboardData({
      projectKey: 'PAG',
      limit: 2,
    });
    assert.equal(page1.truncated, true);
    assert.equal(page1.nextPageToken, 'tok-page-2');
    assert.deepEqual(
      page1.tasks.map((t) => t.key),
      ['PAG-1']
    );

    const page2 = await stack.resolverClient.getDashboardData({
      projectKey: 'PAG',
      limit: 2,
      nextPageToken: page1.nextPageToken ?? undefined,
    });
    assert.equal(page2.truncated, false);
    assert.equal(page2.nextPageToken, null);
    assert.deepEqual(
      page2.tasks.map((t) => t.key),
      ['PAG-2']
    );
    assert.equal(receivedBodies[1].nextPageToken, 'tok-page-2');
  });
});

test('10. Demo Mode remains completely isolated and unchanged', async () => {
  assert.equal(isJiraConnected(), false);
  assert.equal(getActiveDataSourceMode(), 'demo');
  assert.equal(getDataSource(), demoService);
  assert.equal(getIntegrationStatusForMode('jira').connected, false);
  assert.equal(getIntegrationStatusForMode('demo').mode, 'demo');

  const demoTasks = await demoService.getTasks();
  const demoMembers = await demoService.getTeamMembers();
  const demoVelocity = await demoService.getVelocity();

  assert.equal(demoTasks.length, 10);
  assert.equal(demoMembers.length, 5);
  assert.equal(demoVelocity.length, 6);
  assert.equal(demoMembers[1].assignedHours, 44);
  assert.equal(demoMembers[1].capacityHours, 40);
});
