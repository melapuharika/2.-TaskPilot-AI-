import test from 'node:test';
import assert from 'node:assert/strict';
import { demoService, DEMO_INTEGRATION_STATUS } from '../src/services/demoService.ts';
import { isJiraConnected, JIRA_INTEGRATION_PLACEHOLDER } from '../src/services/jiraService.ts';

test('demoService.getAttentionSignals returns populated advisory signals for demo dataset', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();

  const signals = await demoService.getAttentionSignals(tasks, team, '2026-12-20');

  assert.ok(signals.length > 0, 'Expected at least one attention signal');
  assert.ok(signals.some((s) => s.ruleId === 'blocked' && s.taskKey === 'TP-108'));
  assert.ok(signals.some((s) => s.ruleId === 'team-overload' && s.teamMemberId === 'tm-2'));
  assert.ok(signals.some((s) => s.ruleId === 'approaching-deadline' && s.taskKey === 'TP-102'));
  assert.ok(signals.every((s) => s.explanation.length > 0 && s.recommendedStep.length > 0));
});

test('demoService.getAttentionSignals returns empty array when no signals apply', async () => {
  const tasks = await demoService.getTasks();
  const allDone = tasks.map((t) => ({ ...t, status: 'done' as const }));
  const team = await demoService.getTeamMembers();
  const healthyTeam = team.map((m) => ({ ...m, assignedHours: Math.min(m.assignedHours, m.capacityHours) }));

  const signals = await demoService.getAttentionSignals(allDone, healthyTeam, '2026-12-20');
  assert.deepEqual(signals, []);
});

test('marking TP-108 done clears its blocked signal without mutating source demo data', async () => {
  const tasks = await demoService.getTasks();
  const team = await demoService.getTeamMembers();
  const updated = tasks.map((t) => (t.key === 'TP-108' ? { ...t, status: 'done' as const } : t));

  const signals = await demoService.getAttentionSignals(updated, team, '2026-12-20');
  assert.equal(signals.some((s) => s.taskKey === 'TP-108'), false);

  const originalAgain = await demoService.getTasks();
  const tp108 = originalAgain.find((t) => t.key === 'TP-108');
  assert.equal(tp108?.status, 'review');
});

test('Jira remains disconnected and never fakes a successful connection status', async () => {
  assert.equal(isJiraConnected(), false);
  assert.equal(JIRA_INTEGRATION_PLACEHOLDER.mode, 'jira');
  assert.equal(JIRA_INTEGRATION_PLACEHOLDER.connected, false);
  assert.match(JIRA_INTEGRATION_PLACEHOLDER.label, /Not Connected/i);

  const demoStatus = await demoService.getIntegrationStatus();
  assert.equal(demoStatus.mode, 'demo');
  assert.equal(demoStatus.connected, false);
  assert.equal(DEMO_INTEGRATION_STATUS.label, 'Demo Mode – Not Connected to Jira');
});
