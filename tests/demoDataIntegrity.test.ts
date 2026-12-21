import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_ACTIVITY,
  DEMO_AI_INSIGHTS,
  DEMO_PROMPT_SUGGESTIONS,
  DEMO_SAVED_REPORTS,
  DEMO_TASKS,
  DEMO_TEAM_MEMBERS,
  DEMO_VELOCITY,
} from '../src/data/mockData.ts';

const VALID_STATUSES = new Set(['todo', 'in-progress', 'review', 'done']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);
const VALID_AVAILABILITIES = new Set(['Available', 'Busy', 'Overloaded', 'Unknown']);

test('DEMO_TASKS has unique IDs/keys, valid fields, and valid assignee references', () => {
  assert.equal(DEMO_TASKS.length, 10);

  const ids = new Set<string>();
  const keys = new Set<string>();
  const memberIds = new Set(DEMO_TEAM_MEMBERS.map((m) => m.id));

  for (const task of DEMO_TASKS) {
    assert.equal(ids.has(task.id), false, `Duplicate task id: ${task.id}`);
    assert.equal(keys.has(task.key), false, `Duplicate task key: ${task.key}`);
    ids.add(task.id);
    keys.add(task.key);

    assert.match(task.key, /^TP-\d+$/);
    assert.ok(task.title.trim().length > 0, `Blank title on ${task.key}`);
    assert.ok(task.description.trim().length > 0, `Blank description on ${task.key}`);
    assert.ok(VALID_STATUSES.has(task.status), `Invalid status on ${task.key}`);
    assert.ok(VALID_PRIORITIES.has(task.priority), `Invalid priority on ${task.key}`);
    assert.ok(task.category.trim().length > 0, `Blank category on ${task.key}`);

    if (task.assigneeId !== null) {
      assert.ok(memberIds.has(task.assigneeId), `Unknown assignee ${task.assigneeId} on ${task.key}`);
    }
    if (task.storyPoints !== null) {
      assert.ok(Number.isFinite(task.storyPoints) && task.storyPoints > 0);
    }
    if (task.dueDate !== null) {
      assert.match(task.dueDate, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});

test('DEMO_TEAM_MEMBERS counts match DEMO_TASKS and workload hours are valid', () => {
  assert.equal(DEMO_TEAM_MEMBERS.length, 5);
  const memberIds = new Set<string>();

  for (const member of DEMO_TEAM_MEMBERS) {
    assert.equal(memberIds.has(member.id), false, `Duplicate member id: ${member.id}`);
    memberIds.add(member.id);

    assert.ok(member.name.trim().length > 0);
    assert.ok(VALID_AVAILABILITIES.has(member.availability));
    assert.ok(
      typeof member.capacityHours === 'number' &&
        Number.isFinite(member.capacityHours) &&
        member.capacityHours > 0
    );
    assert.ok(
      typeof member.assignedHours === 'number' &&
        Number.isFinite(member.assignedHours) &&
        member.assignedHours >= 0
    );

    const memberTasks = DEMO_TASKS.filter((t) => t.assigneeId === member.id);
    const doneCount = memberTasks.filter((t) => t.status === 'done').length;
    const activeCount = memberTasks.filter((t) => t.status !== 'done').length;

    assert.equal(
      member.completedThisSprint,
      doneCount,
      `completedThisSprint mismatch for ${member.name}`
    );
    assert.equal(member.activeTasks, activeCount, `activeTasks mismatch for ${member.name}`);

    const isOverloaded = member.assignedHours > member.capacityHours;
    assert.equal(
      member.availability === 'Overloaded',
      isOverloaded,
      `Availability overloaded flag mismatch for ${member.name}`
    );
  }
});

test('DEMO_VELOCITY and DEMO_AI_INSIGHTS stay internally consistent and separate from task completion', () => {
  assert.equal(DEMO_VELOCITY.length, 6);
  const sprints = new Set<string>();

  for (const point of DEMO_VELOCITY) {
    assert.equal(sprints.has(point.sprint), false, `Duplicate sprint: ${point.sprint}`);
    sprints.add(point.sprint);
    assert.ok(Number.isFinite(point.planned) && point.planned > 0);
    assert.ok(Number.isFinite(point.completed) && point.completed >= 0);
  }

  const sprint14Velocity = DEMO_VELOCITY.find((v) => v.sprint === 'Sprint 14');
  assert.ok(sprint14Velocity);
  assert.equal(sprint14Velocity.planned, 40);
  assert.equal(sprint14Velocity.completed, 29);

  // Confirm task completion and story-point completion remain distinct from Sprint 14 velocity (29)
  const doneCount = DEMO_TASKS.filter((t) => t.status === 'done').length;
  const donePoints = DEMO_TASKS.filter((t) => t.status === 'done').reduce(
    (sum, t) => sum + (t.storyPoints ?? 0),
    0
  );
  assert.equal(doneCount, 4);
  assert.equal(donePoints, 12);
  assert.notEqual(donePoints, sprint14Velocity.completed);

  // Primary AI insight reflects current task/point completion explicitly
  assert.match(DEMO_AI_INSIGHTS[0].title, /40% task completion/);
  assert.match(DEMO_AI_INSIGHTS[0].title, /30% story points done/);

  // Basic integrity for supporting demo arrays
  assert.ok(DEMO_ACTIVITY.length > 0);
  assert.ok(DEMO_SAVED_REPORTS.length > 0);
  assert.equal(DEMO_PROMPT_SUGGESTIONS.length, 9);
  assert.equal(new Set(DEMO_PROMPT_SUGGESTIONS).size, DEMO_PROMPT_SUGGESTIONS.length);
});

test('Demo datasets are not mutated by reading or inspecting them', () => {
  const snapshot = JSON.stringify({
    tasks: DEMO_TASKS,
    members: DEMO_TEAM_MEMBERS,
    velocity: DEMO_VELOCITY,
    insights: DEMO_AI_INSIGHTS,
  });

  // Shallow clone & freeze simulation
  const frozenTasks = DEMO_TASKS.map((t) => Object.freeze({ ...t }));
  const frozenMembers = DEMO_TEAM_MEMBERS.map((m) => Object.freeze({ ...m }));
  assert.equal(frozenTasks.length, DEMO_TASKS.length);
  assert.equal(frozenMembers.length, DEMO_TEAM_MEMBERS.length);

  const afterSnapshot = JSON.stringify({
    tasks: DEMO_TASKS,
    members: DEMO_TEAM_MEMBERS,
    velocity: DEMO_VELOCITY,
    insights: DEMO_AI_INSIGHTS,
  });
  assert.equal(afterSnapshot, snapshot);
});
