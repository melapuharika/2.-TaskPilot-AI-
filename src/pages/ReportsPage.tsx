/**
 * ReportsPage.tsx
 * Analytics & Reporting view with:
 * - Real client-side CSV export (downloads Sprint 14 demo tasks directly)
 * - Category progress breakdown bars
 * - Velocity chart
 * - Saved reports table
 */

import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, CheckCircle2 } from 'lucide-react';
import { EmptyState } from '../components/AsyncState';
import { HorizontalBarRow, VelocityBarChart } from '../components/Charts';
import { buildReportCsvFilename, buildTasksCsv } from '../utils/csv';
import type { SavedReport, SprintVelocityPoint, TaskItem } from '../types';

interface ReportsPageProps {
  tasks: TaskItem[];
  velocity: SprintVelocityPoint[];
  reports: SavedReport[];
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ tasks, velocity, reports }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [exportedMessage, setExportedMessage] = useState<string | null>(null);
  const exportTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const categories = ['All', ...Array.from(new Set(tasks.map((t) => t.category)))];
  const filtered =
    selectedCategory === 'All' ? tasks : tasks.filter((t) => t.category === selectedCategory);

  const categoryBreakdown = Array.from(new Set(tasks.map((t) => t.category))).map((category) => {
    const items = tasks.filter((t) => t.category === category);
    const done = items.filter((t) => t.status === 'done').length;
    const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
    return { category, total: items.length, done, pct };
  });

  const handleExportCsv = () => {
    const csv = buildTasksCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildReportCsvFilename(selectedCategory);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setExportedMessage(`Exported ${filtered.length} demo task(s) to CSV.`);
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = window.setTimeout(() => {
      setExportedMessage(null);
      exportTimerRef.current = null;
    }, 4000);
  };

  return (
    <>
      <div className="card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <h2 className="card-title">Export Demo Sprint Report</h2>
            <p className="card-subtitle">
              Filter by category and download a real CSV snapshot directly from your browser.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
            <select
              className="select"
              style={{ width: 'auto', minWidth: '150px' }}
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter report category"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>

            <button type="button" className="btn btn-primary" onClick={handleExportCsv}>
              <Download size={15} /> Export CSV ({filtered.length})
            </button>
          </div>
        </div>

        {exportedMessage && (
          <div
            style={{
              marginTop: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              color: 'var(--color-success)',
              fontWeight: 500,
            }}
          >
            <CheckCircle2 size={15} /> {exportedMessage}
          </div>
        )}
      </div>

      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Velocity Overview</h2>
              <p className="card-subtitle">
                {velocity.length === 0
                  ? 'No historical demo sprints loaded'
                  : velocity.length === 1
                  ? 'Completed vs. planned points for 1 demo sprint'
                  : `Completed vs. planned points over ${velocity.length} demo sprints`}
              </p>
            </div>
          </div>
          <VelocityBarChart data={velocity} />
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Completion by Category</h2>
              <p className="card-subtitle">Percentage of done tasks per discipline</p>
            </div>
          </div>
          {categoryBreakdown.length === 0 ? (
            <EmptyState
              compact
              title="No category data available"
              description="Add or load tasks to view completion progress by discipline."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {categoryBreakdown.map((item) => (
                <HorizontalBarRow
                  key={item.category}
                  label={item.category}
                  valueLabel={`${item.done}/${item.total} done (${item.pct}%)`}
                  percent={item.pct}
                  color={
                    item.pct >= 75
                      ? 'var(--color-success)'
                      : item.pct >= 40
                      ? 'var(--accent-primary)'
                      : 'var(--color-warning)'
                  }
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '20px 20px 12px' }}>
          <h2 className="card-title">Saved Report Templates (Demo)</h2>
          <p className="card-subtitle">Reusable summaries prepared for future Jira reporting</p>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Report Name</th>
                <th>Type</th>
                <th>Date Range</th>
                <th>Generated</th>
                <th>Format</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 0 }}>
                    <EmptyState
                      compact
                      title="No saved report templates"
                      description="You can still export the active sprint task list as CSV using the button above."
                    />
                  </td>
                </tr>
              ) : (
                reports.map((report) => (
                <tr key={report.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 500 }}>
                      {report.format === 'CSV' ? (
                        <FileSpreadsheet size={16} style={{ color: 'var(--color-success)' }} />
                      ) : (
                        <FileText size={16} style={{ color: 'var(--accent-primary)' }} />
                      )}
                      {report.title}
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-neutral">{report.type}</span>
                  </td>
                  <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{report.dateRange}</td>
                  <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{report.generatedOn}</td>
                  <td>
                    <span className="badge badge-info">{report.format}</span>
                  </td>
                  <td>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
                      <Download size={13} /> Download CSV
                    </button>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
