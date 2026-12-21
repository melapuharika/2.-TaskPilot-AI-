/**
 * TaskPilot AI — CSV Export Utilities (csv.ts)
 * ----------------------------------------------------------------------------
 * Pure, dependency-free CSV helpers extracted from ReportsPage.tsx so the
 * OWASP formula-injection defense, RFC-style quoting, and filename sanitization
 * can be unit tested directly without changing any UI behavior.
 */

import type { TaskItem } from '../types/index.ts';

export const REPORT_CSV_HEADERS = [
  'Key',
  'Title',
  'Status',
  'Priority',
  'Category',
  'StoryPoints',
  'DueDate',
] as const;

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV injection defense) and
 * wraps every cell in double quotes with internal quotes doubled.
 * If a string cell starts with =, +, -, @, tab, or CR (even after leading spaces
 * or tabs), prefixes a single quote so spreadsheet apps treat it as plain text.
 */
export function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) {
    return '""';
  }
  let text = String(val);
  if (typeof val === 'string' && /^[ \t]*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Builds the exact CSV string downloaded by ReportsPage.
 */
export function buildTasksCsv(tasks: readonly TaskItem[]): string {
  const rows = tasks.map((t) =>
    [t.key, t.title, t.status, t.priority, t.category, t.storyPoints ?? '', t.dueDate ?? '']
      .map(escapeCsvCell)
      .join(',')
  );
  return [REPORT_CSV_HEADERS.join(','), ...rows].join('\n');
}

/**
 * Builds a filesystem-safe CSV filename for the selected report category.
 */
export function buildReportCsvFilename(selectedCategory: string): string {
  const safeSlug = selectedCategory.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `taskpilot-demo-report-${safeSlug}.csv`;
}
