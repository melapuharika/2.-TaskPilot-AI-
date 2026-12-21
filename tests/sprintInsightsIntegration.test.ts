import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';
import { generateSprintInsights } from '../src/services/sprintInsightsEngine.ts';

test('demoService handles sprint insights prompt without mixing velocity or making network calls', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const tasks = await demoService.getTasks();
    const team = await demoService.getTeamMembers();

    const reply = await demoService.generateAssistantReply(
      'Sprint insights and workload recommendations',
      tasks,
      team
    );

    assert.equal(reply.suggestedSection, 'overview');
    assert.match(reply.text, /\[Local Rule-Based Sprint Insights · Advisory Only\]/);
    assert.match(reply.text, /Task completion: 4\/10 Done \(40%\)/);
    assert.match(reply.text, /Story points: 12\/40 pts Done \(30%\)/);
    assert.match(reply.text, /separate from velocity history/);
    assert.match(reply.text, /163h \/ 189h \(86%\)/);
    assert.match(reply.text, /Priya Nair \(44h\/40h, 110%\)/);
    assert.match(reply.text, /Sofia Patel \(11h open\)/);
    assert.match(reply.text, /Alex Morgan \(7h open\)/);
    assert.match(reply.text, /Marcus Reed \(7h open\)/);
    assert.doesNotMatch(reply.text, /29\/40/); // never mixes historical DEMO_VELOCITY!

    const report = generateSprintInsights(tasks, team, { referenceDate: '2026-12-20' });
    assert.deepEqual(report.workload.availableHelperIds, ['tm-4', 'tm-1', 'tm-5']);
    assert.deepEqual(report.workload.overloadedMemberIds, ['tm-2']);
    assert.ok(report.recommendations.some((r) => r.id === 'blocked-tasks'));
    assert.ok(report.recommendations.some((r) => r.id === 'capacity-overload'));
    assert.ok(report.recommendations.some((r) => r.id === 'review-bottleneck'));
    assert.ok(report.recommendations.some((r) => r.id === 'approaching-deadlines'));
    assert.ok(report.recommendations.some((r) => r.id === 'incomplete-data'));

    const suggestions = await demoService.getPromptSuggestions();
    assert.ok(suggestions.includes('Sprint insights and workload recommendations'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('preserves every existing AI Assistant prompt and navigation target unchanged', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const cases = [
    ['Summarize TP-108', /\[Local Rule-Based Summary\]/, 'my-tasks'],
    ['Suggest task priorities', /\[Local Rule-Based Priority Suggestions · Advisory Only\]/, 'my-tasks'],
    ['Priority for TP-102', /TP-102 — Suggested:/, 'my-tasks'],
    ['Summarize Sprint 14 progress', /\[Demo AI Reply — Sprint 14 Snapshot\]/, 'reports'],
    ['Who is overloaded this week?', /Team members above capacity:/, 'team-insights'],
    ['Which tasks are at risk or blocked?', /Found 2 task\(s\) needing attention:/, 'my-tasks'],
    ['Draft a daily standup update', /\[Demo AI Reply — Standup Draft\]/, 'overview'],
    ['How will Jira connect later?', /\[Demo AI Reply — Architecture Note\]/, 'settings'],
  ] as const;

  for (const [prompt, expectedPattern, expectedSection] of cases) {
    const reply = await demoService.generateAssistantReply(prompt, tasks, team);
    assert.match(reply.text, expectedPattern, `Unexpected reply for prompt: ${prompt}`);
    assert.equal(reply.suggestedSection, expectedSection, `Unexpected section for prompt: ${prompt}`);
  }
});
