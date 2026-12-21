/**
 * Charts.tsx
 * Lightweight, zero-dependency SVG & CSS charts powered by design tokens.
 * Keeping charts self-contained avoids paid services, heavy bundles, and
 * ensures clean light/dark theme switching.
 */

import React from 'react';
import { EmptyState } from './AsyncState';
import type { SprintVelocityPoint } from '../types';

/* ---- 1. Sprint Velocity Grouped Bar Chart ---- */
export const VelocityBarChart: React.FC<{ data: SprintVelocityPoint[] }> = ({ data }) => {
  if (data.length === 0) {
    return (
      <EmptyState
        compact
        title="No velocity data available"
        description="Sprint velocity trends will appear once historical sprint points are loaded."
      />
    );
  }

  const maxValue = Math.max(...data.flatMap((d) => [d.planned, d.completed]), 10);

  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
          gap: '12px',
          alignItems: 'end',
          height: '200px',
          paddingTop: '12px',
          paddingBottom: '8px',
          borderBottom: '1px solid var(--border-subtle)',
        }}
        role="img"
        aria-label="Sprint velocity chart comparing planned and completed story points"
      >
        {data.map((point) => {
          const plannedHeight = Math.round((point.planned / maxValue) * 100);
          const completedHeight = Math.round((point.completed / maxValue) * 100);

          return (
            <div
              key={point.sprint}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                height: '100%',
                justifyContent: 'flex-end',
                gap: '6px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  gap: '6px',
                  height: '160px',
                  width: '100%',
                }}
              >
                <div
                  title={`${point.sprint} Planned: ${point.planned} pts`}
                  style={{
                    width: '16px',
                    height: `${plannedHeight}%`,
                    minHeight: point.planned > 0 ? '4px' : '0px',
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--border-strong)',
                    transition: 'height 350ms ease',
                  }}
                />
                <div
                  title={`${point.sprint} Completed: ${point.completed} pts`}
                  style={{
                    width: '16px',
                    height: `${completedHeight}%`,
                    minHeight: point.completed > 0 ? '4px' : '0px',
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--accent-primary)',
                    transition: 'height 350ms ease',
                  }}
                />
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {point.sprint.replace('Sprint ', 'S')}
              </span>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          marginTop: '12px',
          fontSize: '12px',
          color: 'var(--text-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '3px',
              background: 'var(--border-strong)',
            }}
          />
          Planned pts
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '3px',
              background: 'var(--accent-primary)',
            }}
          />
          Completed pts
        </span>
      </div>
    </div>
  );
};

/* ---- 2. Task Status Donut Chart ---- */
export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const StatusDonutChart: React.FC<{
  segments: DonutSegment[];
  centerLabel?: string;
}> = ({ segments, centerLabel = 'Tasks' }) => {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 56;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '24px',
      }}
    >
      <div style={{ position: 'relative', width: '150px', height: '150px', flexShrink: 0 }}>
        <svg viewBox="0 0 150 150" width="150" height="150" role="img" aria-label="Task status distribution">
          <circle
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            stroke="var(--bg-surface-hover)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              const segLength = (seg.value / total) * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segLength;
              return (
                <circle
                  key={seg.label}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${segLength} ${circumference - segLength}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  transform="rotate(-90 75 75)"
                  style={{ transition: 'stroke-dasharray 350ms ease' }}
                />
              );
            })}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1 }}>
            {total}
          </span>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{centerLabel}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '140px', flex: 1 }}>
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                <span
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    background: seg.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>{seg.label}</span>
              </span>
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {seg.value} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---- 3. Horizontal Bar Metric Row ---- */
export const HorizontalBarRow: React.FC<{
  label: string;
  valueLabel: string;
  percent: number;
  color: string;
  sublabel?: string;
}> = ({ label, valueLabel, percent, color, sublabel }) => {
  const clamped = Math.min(Math.max(percent, 0), 100);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>{label}</span>
          {sublabel && (
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '6px' }}>{sublabel}</span>
          )}
        </div>
        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
          {valueLabel}
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${clamped}%`, background: color }} />
      </div>
    </div>
  );
};
