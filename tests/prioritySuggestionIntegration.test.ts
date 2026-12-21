import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService } from '../src/services/demoService.ts';
import type { TaskItem } from '../src/types/index.ts';

test('demoService handles batch priority suggestion prompts without network calls or mutation', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    const tasks = await demoService.getTasks();
    const team = await demoService.getTeamMembers();
    const beforePriorities = tasks.map((t) => [t.key, t.priority]);

    const reply1 = await demoService.generateAssistantReply('Suggest task priorities', tasks, team);
    const reply2 = await demoService.generateAssistantReply('priority suggestions', tasks, team);

    assert.equal(reply1.suggestedSection, 'my-tasks');
    assert.match(reply1.text, /\[Local Rule-Based Priority Suggestions · Advisory Only\]/);
    assert.match(reply1.text, /actual task priorities remain unchanged/);

    assert.equal(reply2.suggestedSection, 'my-tasks');
    assert.match(reply2.text, /\[Local Rule-Based Priority Suggestions · Advisory Only\]/);

    // Verify zero mutation of actual task.priority
    assert.deepEqual(
      tasks.map((t) => [t.key, t.priority]),
      beforePriorities
    );

    const suggestions = await demoService.getPromptSuggestions();
    assert.ok(suggestions.includes('Suggest task priorities'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('demoService recommends raising priority for an overdue low-priority task without changing it', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();
  const overdueLow: TaskItem = {
    id: 't-overdue',
    key: 'TP-777',
    title: 'Fix expired cert',
    description: 'Security renewal.',
    status: 'in-progress',
    priority: 'low',
    assigneeId: 'tm-1',
    category: 'DevOps',
    storyPoints: 2,
    dueDate: '2020-01-01', // clearly overdue regardless of current date
    sprint: 'Sprint 14',
    aiRiskFlag: 'none',
  };

  const reply = await demoService.generateAssistantReply(
    'Suggest priority for TP-777',
    [overdueLow, ...tasks],
    team
  );

  assert.equal(reply.suggestedSection, 'my-tasks');
  assert.match(reply.text, /TP-777 — Suggested: Raise from Low → High/);
  assert.equal(overdueLow.priority, 'low'); // never mutated
});

test('demoService handles single-task priority prompts and unknown task keys honestly', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const tp108 = await demoService.generateAssistantReply('Suggest priority for TP-108', tasks, team);
  assert.equal(tp108.suggestedSection, 'my-tasks');
  assert.match(tp108.text, /TP-108 — Suggested:/);
  assert.match(tp108.text, /Explicitly marked as blocked\./);

  const tp102 = await demoService.generateAssistantReply('Priority for TP-102', tasks, team);
  assert.equal(tp102.suggestedSection, 'my-tasks');
  assert.match(tp102.text, /TP-102 — Suggested:/);
  assert.match(tp102.text, /at-risk/);

  const unknown = await demoService.generateAssistantReply('Suggest priority for TP-999', tasks, team);
  assert.equal(unknown.suggestedSection, 'my-tasks');
  assert.match(unknown.text, /Task TP-999 was not found/);
});

test('preserves all existing AI Assistant prompts alongside priority suggestions', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const summarize = await demoService.generateAssistantReply('Summarize TP-108', tasks, team);
  assert.match(summarize.text, /\[Local Rule-Based Summary\]/);
  assert.match(summarize.text, /TP-108: Refine team workload alert thresholds/);

  const sprint = await demoService.generateAssistantReply('Summarize Sprint 14 progress', tasks, team);
  assert.match(sprint.text, /Sprint 14 Snapshot/);

  const overload = await demoService.generateAssistantReply('Who is overloaded this week?', tasks, team);
  assert.match(overload.text, /Priya Nair/);

  const risk = await demoService.generateAssistantReply('Which tasks are at risk or blocked?', tasks, team);
  assert.match(risk.text, /TP-108/);

  const standup = await demoService.generateAssistantReply('Draft a daily standup update', tasks, team);
  assert.match(standup.text, /Standup Draft/);

  const jira = await demoService.generateAssistantReply('How will Jira connect later?', tasks, team);
  assert.match(jira.text, /Architecture Note/);
});
