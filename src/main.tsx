/**
 * main.tsx
 * Browser entry point: imports our CSS layers in order (tokens -> global -> layout)
 * and renders the root React <App /> component into #root in index.html.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import './styles/layout.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { createInitialForgeBridge } from './services/forgeBridgeBootstrap';
import App from './App';

const forgeBridge = createInitialForgeBridge();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App bridge={forgeBridge} />
    </ErrorBoundary>
  </React.StrictMode>
);
