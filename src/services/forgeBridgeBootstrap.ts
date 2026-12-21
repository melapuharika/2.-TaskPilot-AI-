/**
 * TaskPilot AI — Forge Frontend Bridge Bootstrap (forgeBridgeBootstrap.ts)
 * ----------------------------------------------------------------------------
 * Detects whether TaskPilot AI is running in a standalone browser tab versus
 * inside an embedded Atlassian Jira iframe:
 *
 * - Standalone mode (`window.self === window.top` or non-browser environment):
 *   Returns `null` so `<App />` runs Demo Mode identically with zero bridge
 *   calls and zero `@forge/bridge` download.
 * - Embedded iframe mode (`window.self !== window.top` or cross-origin error):
 *   Returns a frozen, strictly read-only `ForgeBridgeAdapter` that lazily loads
 *   `@forge/bridge` via dynamic `import('@forge/bridge')`, wraps both
 *   `view.getContext()` and `invoke()` with a safe timeout, allows ONLY
 *   `getDashboardData`, and NEVER silently falls back to Demo Mode on failure.
 */

import type { ForgeBridgeAdapter } from './forgeBridge.ts';
import { GET_DASHBOARD_DATA_RESOLVER_KEY } from './jiraService.ts';

export const DEFAULT_BRIDGE_TIMEOUT_MS = 10_000;

export interface WindowFrameLike {
  readonly self: unknown;
  readonly top: unknown;
}

export interface ForgeBridgeModuleLike {
  readonly view?: {
    readonly getContext?: () => Promise<unknown>;
  };
  readonly invoke?: (
    functionKey: string,
    payload?: Record<string, unknown>
  ) => Promise<unknown>;
}

export interface CreateForgeBridgeOptions {
  /** Override iframe check (used by unit tests). */
  readonly isIframe?: boolean;
  /** Override window reference used by `isEmbeddedInIframe`. */
  readonly win?: WindowFrameLike | null;
  /** Override timeout duration in milliseconds (must be finite and > 0). */
  readonly timeoutMs?: number;
  /** Override dynamic module loader (defaults to `() => import('@forge/bridge')`). */
  readonly loadModule?: () => Promise<ForgeBridgeModuleLike>;
}

/**
 * Safely detects embedded iframe execution without throwing on cross-origin
 * parent window restrictions.
 */
export function isEmbeddedInIframe(win?: WindowFrameLike | null): boolean {
  const target =
    win !== undefined ? win : typeof window !== 'undefined' ? window : null;
  if (!target) {
    return false;
  }

  try {
    return target.self !== target.top;
  } catch {
    // Accessing `window.top` across origins throws SecurityError -> inside an iframe.
    return true;
  }
}

/**
 * Bounds a bridge promise with a safe timeout and always clears the timer so
 * neither browsers nor test runners retain dangling timers.
 */
export function withBridgeTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = DEFAULT_BRIDGE_TIMEOUT_MS,
  label = 'Forge bridge request'
): Promise<T> {
  const safeTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : DEFAULT_BRIDGE_TIMEOUT_MS;

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutError = new Error(`${label} timed out after ${safeTimeoutMs}ms.`);
      timeoutError.name = 'BridgeTimeoutError';
      reject(timeoutError);
    }, safeTimeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isValidBridgeModule(
  mod: unknown
): mod is {
  readonly view: { readonly getContext: () => Promise<unknown> };
  readonly invoke: (
    functionKey: string,
    payload?: Record<string, unknown>
  ) => Promise<unknown>;
} {
  if (!mod || typeof mod !== 'object') return false;
  const candidate = mod as ForgeBridgeModuleLike;
  return (
    Boolean(candidate.view) &&
    typeof candidate.view === 'object' &&
    typeof candidate.view.getContext === 'function' &&
    typeof candidate.invoke === 'function'
  );
}

/**
 * Creates the initial runtime `ForgeBridgeAdapter`:
 * - Returns `null` in standalone browser mode (preserving Demo Mode unchanged).
 * - Returns a frozen, read-only adapter in iframe mode that dynamically imports
 *   `@forge/bridge`, validates its exports, enforces timeouts, and allows ONLY
 *   the read-only `getDashboardData` resolver.
 */
export function createInitialForgeBridge(
  options: CreateForgeBridgeOptions = {}
): ForgeBridgeAdapter | null {
  const embedded =
    typeof options.isIframe === 'boolean'
      ? options.isIframe
      : isEmbeddedInIframe(options.win);

  if (!embedded) {
    return null;
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_BRIDGE_TIMEOUT_MS;

  const loadModule =
    options.loadModule ??
    ((): Promise<ForgeBridgeModuleLike> =>
      import('@forge/bridge') as unknown as Promise<ForgeBridgeModuleLike>);

  let cachedModulePromise: Promise<ForgeBridgeModuleLike> | null = null;

  const getValidatedBridge = async () => {
    if (!cachedModulePromise) {
      cachedModulePromise = withBridgeTimeout(
        Promise.resolve().then(() => loadModule()),
        timeoutMs,
        'Forge bridge initialization'
      ).catch(() => {
        // Allow Retry to attempt loading again on transient failures.
        cachedModulePromise = null;
        throw new Error('Unable to initialize the Atlassian Forge bridge.');
      });
    }

    const mod = await cachedModulePromise;
    if (!isValidBridgeModule(mod)) {
      cachedModulePromise = null;
      throw new Error('Atlassian Forge bridge is missing required read-only APIs.');
    }

    return mod;
  };

  const adapter: ForgeBridgeAdapter = {
    getContext: async (): Promise<unknown> => {
      const bridge = await getValidatedBridge();
      return withBridgeTimeout(
        bridge.view.getContext(),
        timeoutMs,
        'Forge project context lookup'
      );
    },

    invoke: async (
      functionKey: string,
      payload?: Record<string, unknown>
    ): Promise<unknown> => {
      // Strictly read-only client allowlist: only `getDashboardData` is permitted.
      if (functionKey !== GET_DASHBOARD_DATA_RESOLVER_KEY) {
        throw new Error('Only read-only Jira dashboard queries are permitted.');
      }

      const bridge = await getValidatedBridge();
      return withBridgeTimeout(
        bridge.invoke(functionKey, payload),
        timeoutMs,
        'Forge resolver invocation'
      );
    },
  };

  return Object.freeze(adapter);
}
