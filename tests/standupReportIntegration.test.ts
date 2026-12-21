import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';

test('demoService handles daily standup & progress report prompts honestly without network calls', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const tasks = await demoService.getTasks();
    const team = await demoService.getTeamMembers();

    for (const prompt of [
      'Generate daily standup and progress report',
      'standup report',
    ]) {
      const reply = await demoService.generateAssistantReply(prompt, tasks, team);

      assert.equal(reply.suggestedSection, 'reports');
      assert.match(reply.text, /\[Local Rule-Based Daily Standup & Progress Report · Advisory Only\]/);
      assert.match(reply.text, /Data Source: Demo Mode – Sample Data \(Not Connected to Jira\)/);
      assert.match(reply.text, /Task completion: 4\/10 Done \(40%\)/);
      assert.match(reply.text, /Story points: 12\/40 pts Done \(30%\)/);
      assert.match(reply.text, /Team utilization: 163h \/ 189h \(86%\)/);
      assert.doesNotMatch(reply.text, /29\/40/); // never mixes historical DEMO_VELOCITY
      assert.match(reply.text, /Advisory only\. No tasks were modified, assigned, or synced to Jira\./);
    }

    const suggestions = await demoService.getPromptSuggestions();
    assert.ok(suggestions.includes('Generate daily standup and progress report'));
    assert.equal(suggestions.length, 9);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('preserves all 8 existing AI Assistant prompt routes and navigation targets', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const cases = [
    ['Summarize TP-108', /\[Local Rule-Based Summary\]/, 'my-tasks'],
    ['Suggest task priorities', /\[Local Rule-Based Priority Suggestions · Advisory Only\]/, 'my-tasks'],
    ['Priority for TP-102', /TP-102 — Suggested:/, 'my-tasks'],
    ['Sprint insights and workload recommendations', /\[Local Rule-Based Sprint Insights · Advisory Only\]/, 'overview'],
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
