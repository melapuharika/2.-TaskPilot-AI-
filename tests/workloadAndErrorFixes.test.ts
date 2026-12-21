import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_TEAM_MEMBERS,
} from '../src/data/mockData.ts';
import { demoService } from '../src/services/demoService.ts';
import {
  formatOpenHours,
  getAvailableHelpers,
  hasValidHourPair,
} from '../src/utils/workload.ts';
import type { TeamMember } from '../src/types/index.ts';

function makeMember(
  overrides: Partial<TeamMember> & Pick<TeamMember, 'id' | 'name'>
): TeamMember {
  return {
    initials: overrides.name.slice(0, 2).toUpperCase(),
    role: 'Engineer',
    avatarColor: '#4f46e5',
    capacityHours: 40,
    assignedHours: 30,
    completedThisSprint: 0,
    activeTasks: 1,
    focusScore: 80,
    availability: 'Available',
    ...overrides,
  };
}

test('hasValidHourPair rejects NaN, Infinity, -Infinity, negatives, zero capacity, and nulls', () => {
  assert.equal(hasValidHourPair(makeMember({ id: '1', name: 'Valid', capacityHours: 40, assignedHours: 0 })), true);
  assert.equal(hasValidHourPair(makeMember({ id: '2', name: 'Valid', capacityHours: 40, assignedHours: 44 })), true);

  assert.equal(hasValidHourPair(makeMember({ id: '3', name: 'NullCap', capacityHours: null, assignedHours: 10 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '4', name: 'NullAssigned', capacityHours: 40, assignedHours: null })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '5', name: 'ZeroCap', capacityHours: 0, assignedHours: 10 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '6', name: 'NegCap', capacityHours: -40, assignedHours: 10 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '7', name: 'NegAssigned', capacityHours: 40, assignedHours: -5 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '8', name: 'NaNCap', capacityHours: Number.NaN, assignedHours: 10 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '9', name: 'InfCap', capacityHours: Number.POSITIVE_INFINITY, assignedHours: 10 })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '10', name: 'NaNAssigned', capacityHours: 40, assignedHours: Number.NaN })), false);
  assert.equal(hasValidHourPair(makeMember({ id: '11', name: 'NegInf', capacityHours: 40, assignedHours: Number.NEGATIVE_INFINITY })), false);
});

test('getAvailableHelpers only includes valid hour pairs, sorts by open hours then name', () => {
  const demoHelpers = getAvailableHelpers(DEMO_TEAM_MEMBERS);
  assert.deepEqual(
    demoHelpers.map((h) => [h.member.name, h.openHours]),
    [
      ['Sofia Patel', 11],
      ['Alex Morgan', 7],
      ['Marcus Reed', 7],
    ]
  );

  // Invalid members must never be recommended as helpers
  const mixed: TeamMember[] = [
    makeMember({ id: 'm1', name: 'Invalid Neg', capacityHours: 40, assignedHours: -100 }),
    makeMember({ id: 'm2', name: 'Invalid Inf', capacityHours: Number.POSITIVE_INFINITY, assignedHours: 5 }),
    makeMember({ id: 'm3', name: 'Invalid Null', capacityHours: null, assignedHours: 0 }),
    makeMember({ id: 'm4', name: 'Tight', capacityHours: 40, assignedHours: 36 }),
  ];
  assert.deepEqual(getAvailableHelpers(mixed), []);
  assert.equal(formatOpenHours(11), '11h');
  assert.equal(formatOpenHours(7.5), '7.5h');
  assert.equal(formatOpenHours(Number.NaN), '0h');
});

test('demoService overload prompt rejects non-finite and negative hours and never recommends invalid helpers', async () => {
  const team: TeamMember[] = [
    makeMember({ id: 'm1', name: 'Overloaded Dev', capacityHours: 40, assignedHours: 48 }),
    makeMember({ id: 'm2', name: 'Negative Ghost', capacityHours: 40, assignedHours: -20 }),
    makeMember({ id: 'm3', name: 'Infinite Ghost', capacityHours: Number.POSITIVE_INFINITY, assignedHours: 1 }),
    makeMember({ id: 'm4', name: 'NaN Ghost', capacityHours: 40, assignedHours: Number.NaN }),
  ];

  const reply = await demoService.generateAssistantReply('Who is overloaded this week?', [], team);
  assert.equal(reply.suggestedSection, 'team-insights');
  assert.match(reply.text, /Overloaded Dev/);
  assert.doesNotMatch(reply.text, /Negative Ghost/);
  assert.doesNotMatch(reply.text, /Infinite Ghost/);
  assert.doesNotMatch(reply.text, /NaN Ghost/);
  assert.doesNotMatch(reply.text, /NaN|Infinity/);
  assert.doesNotMatch(reply.text, /Suggested rebalance:/);
});
