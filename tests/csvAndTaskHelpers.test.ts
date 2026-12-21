import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReportCsvFilename,
  buildTasksCsv,
  escapeCsvCell,
  REPORT_CSV_HEADERS,
} from '../src/utils/csv.ts';
import { getNextDemoTaskKey } from '../src/utils/taskKey.ts';
import type { TaskItem } from '../src/types/index.ts';

function makeTask(overrides: Partial<TaskItem> & Pick<TaskItem, 'id' | 'key'>): TaskItem {
  return {
    title: 'Sample task',
    description: 'Sample description',
    status: 'todo',
    priority: 'medium',
    assigneeId: 'tm-1',
    category: 'Frontend',
    storyPoints: 3,
    dueDate: '2026-12-25',
    sprint: 'Sprint 14',
    ...overrides,
  };
}

test('escapeCsvCell neutralizes formula injection prefixes including leading whitespace', () => {
  const dangerous = [
    ['=SUM(A1:A2)', `"'=SUM(A1:A2)"`],
    ['+1+1', `"'+1+1"`],
    ['-10+5', `"'-10+5"`],
    ['@cmd|calc', `"'@cmd|calc"`],
    ['\t=1+1', `"'\t=1+1"`],
    ['\r=1+1', `"'\r=1+1"`],
    ['  =HYPERLINK("http://evil.example")', `"'  =HYPERLINK(""http://evil.example"")"`],
    ['\t +2', `"'\t +2"`],
  ] as const;

  for (const [input, expected] of dangerous) {
    assert.equal(escapeCsvCell(input), expected, `Failed to neutralize: ${JSON.stringify(input)}`);
  }

  // Ordinary numbers and safe strings must NOT receive a leading quote
  assert.equal(escapeCsvCell(5), '"5"');
  assert.equal(escapeCsvCell(0), '"0"');
  assert.equal(escapeCsvCell('Sprint 14'), '"Sprint 14"');
});

test('escapeCsvCell escapes double quotes, commas, and embedded newlines safely', () => {
  assert.equal(escapeCsvCell('He said "ship it"'), '"He said ""ship it"""');
  assert.equal(escapeCsvCell('Frontend, Backend'), '"Frontend, Backend"');
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  assert.equal(escapeCsvCell('=1+1, "quote"\nline2'), `"'=1+1, ""quote""\nline2"`);
});

test('escapeCsvCell and buildTasksCsv handle null, undefined, and empty values cleanly', () => {
  assert.equal(escapeCsvCell(null), '""');
  assert.equal(escapeCsvCell(undefined), '""');
  assert.equal(escapeCsvCell(''), '""');

  const csvEmpty = buildTasksCsv([]);
  assert.equal(csvEmpty, REPORT_CSV_HEADERS.join(','));

  const csvWithNulls = buildTasksCsv([
    makeTask({
      id: 't-1',
      key: 'TP-201',
      title: 'Fix "CSV", export\nnow',
      storyPoints: null,
      dueDate: null,
      category: '',
    }),
  ]);
  const lines = csvWithNulls.split('\n');
  assert.equal(lines[0], 'Key,Title,Status,Priority,Category,StoryPoints,DueDate');
  assert.equal(
    csvWithNulls,
    'Key,Title,Status,Priority,Category,StoryPoints,DueDate\n' +
      '"TP-201","Fix ""CSV"", export\nnow","todo","medium","","",""'
  );
});

test('buildReportCsvFilename sanitizes category names into safe filenames', () => {
  assert.equal(buildReportCsvFilename('All'), 'taskpilot-demo-report-all.csv');
  assert.equal(buildReportCsvFilename('AI / ML'), 'taskpilot-demo-report-ai-ml.csv');
  assert.equal(
    buildReportCsvFilename('../../etc/passwd?x=1'),
    'taskpilot-demo-report--etc-passwd-x-1.csv'
  );
  assert.equal(buildReportCsvFilename('Frontend & QA'), 'taskpilot-demo-report-frontend-qa.csv');
  assert.equal(buildReportCsvFilename('   '), 'taskpilot-demo-report--.csv');
});

test('getNextDemoTaskKey handles empty list and existing TP keys', () => {
  assert.equal(getNextDemoTaskKey([]), 'TP-101');
  assert.equal(getNextDemoTaskKey([{ key: 'TP-101' }, { key: 'TP-110' }]), 'TP-111');
  assert.equal(getNextDemoTaskKey([{ key: 'TP-99' }, { key: 'TP-50' }]), 'TP-101');
});

test('getNextDemoTaskKey handles gaps in numbering and ignores non-TP keys', () => {
  assert.equal(
    getNextDemoTaskKey([{ key: 'TP-101' }, { key: 'TP-105' }, { key: 'TP-120' }]),
    'TP-121'
  );
  assert.equal(
    getNextDemoTaskKey([
      { key: 'ENG-500' },
      { key: 'TP-abc' },
      { key: 'TP-102-extra' },
      { key: 'tp-999' },
      { key: 'TP-107' },
    ]),
    'TP-108'
  );
  assert.equal(getNextDemoTaskKey([{ key: 'JIRA-999' }, { key: 'TASK-200' }]), 'TP-101');
});

test('getNextDemoTaskKey prevents collisions even with duplicates or unsorted keys', () => {
  const existing = [
    { key: 'TP-115' },
    { key: 'TP-103' },
    { key: 'TP-115' },
    { key: 'TP-110' },
  ];
  const next = getNextDemoTaskKey(existing);
  assert.equal(next, 'TP-116');
  assert.equal(existing.some((t) => t.key === next), false);

  // Sequential creations stay strictly unique
  const afterAdd = [{ key: next }, ...existing];
  const next2 = getNextDemoTaskKey(afterAdd);
  assert.equal(next2, 'TP-117');
  assert.notEqual(next2, next);
});
