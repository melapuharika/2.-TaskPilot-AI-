/**
 * ErrorBoundary.tsx
 * React Error Boundary providing a safe fallback UI if an unexpected rendering
 * error occurs anywhere inside <App />.
 *
 * Security & honesty guarantees:
 * - Never displays raw error messages, component stacks, or internal details.
 * - Provides a working Reload Page button (`window.location.reload()`).
 */

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally suppress exposing internal error objects or stacks in the UI.
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="card"
            role="alert"
            style={{
              maxWidth: '480px',
              width: '100%',
              padding: '36px 28px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '14px',
              borderColor: 'var(--color-danger-border)',
            }}
          >
            <div
              className="kpi-icon"
              style={{
                width: '48px',
                height: '48px',
                background: 'var(--color-danger-soft)',
                color: 'var(--color-danger)',
              }}
            >
              <AlertCircle size={24} aria-hidden="true" />
            </div>
            <h1 className="card-title" style={{ fontSize: '20px' }}>
              Something went wrong
            </h1>
            <p
              className="card-subtitle"
              style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--text-secondary)' }}
            >
              TaskPilot AI ran into an unexpected display issue. Reload the page to return to your
              workspace. No external data or Jira records were affected.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReload}
              style={{ marginTop: '4px' }}
            >
              <RefreshCw size={15} aria-hidden="true" /> Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
