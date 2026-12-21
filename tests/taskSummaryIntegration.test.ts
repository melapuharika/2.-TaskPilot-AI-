import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';

test('demoService summarizes an existing task key (TP-108) with grounded data and no network calls', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const tasks = await demoService.getTasks();
    const team = await demoService.getTeamMembers();

    const reply = await demoService.generateAssistantReply('Summarize TP-108', tasks, team);

    assert.equal(reply.suggestedSection, 'my-tasks');
    assert.match(reply.text, /\[Local Rule-Based Summary\]/);
    assert.match(reply.text, /TP-108: Refine team workload alert thresholds/);
    assert.match(reply.text, /Status: In Review/);
    assert.match(reply.text, /Priority: Urgent/);
    assert.match(reply.text, /Assignee: Priya Nair/);
    assert.match(reply.text, /Blocker: Explicitly marked as blocked\./);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('demoService returns honest not-found guidance for unknown task keys (TP-999)', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const reply = await demoService.generateAssistantReply('Summarize TP-999', tasks, team);

  assert.equal(reply.suggestedSection, 'my-tasks');
  assert.match(reply.text, /Task TP-999 was not found/);
  assert.match(reply.text, /TP-101/);
});

test('demoService guides user honestly when asked to summarize a task without a key', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const reply = await demoService.generateAssistantReply('Summarize a task', tasks, team);

  assert.equal(reply.suggestedSection, 'my-tasks');
  assert.match(reply.text, /Please specify a task key/);
  assert.match(reply.text, /TP-108/);
});

test('preserves all existing AI Assistant prompts alongside the new Task Summary Engine', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const sprintReply = await demoService.generateAssistantReply(
    'Summarize Sprint 14 progress',
    tasks,
    team
  );
  assert.match(sprintReply.text, /Sprint 14 Snapshot/);
  assert.equal(sprintReply.suggestedSection, 'reports');

  const overloadReply = await demoService.generateAssistantReply(
    'Who is overloaded this week?',
    tasks,
    team
  );
  assert.match(overloadReply.text, /Priya Nair/);
  assert.equal(overloadReply.suggestedSection, 'team-insights');

  const riskReply = await demoService.generateAssistantReply(
    'Which tasks are at risk or blocked?',
    tasks,
    team
  );
  assert.match(riskReply.text, /TP-108/);
  assert.equal(riskReply.suggestedSection, 'my-tasks');

  const standupReply = await demoService.generateAssistantReply(
    'Draft a daily standup update',
    tasks,
    team
  );
  assert.match(standupReply.text, /Standup Draft/);
  assert.equal(standupReply.suggestedSection, 'overview');

  const suggestions = await demoService.getPromptSuggestions();
  assert.ok(suggestions.includes('Summarize TP-108'));
});
