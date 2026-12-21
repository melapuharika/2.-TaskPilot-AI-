import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'backend', 'dist');
const OUT_FILE = path.join(OUT_DIR, 'index.js');
const OUT_PKG = path.join(OUT_DIR, 'package.json');

test('manual Forge bundle builds cleanly as CommonJS and fails closed on invalid context', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network fetch must NEVER be called!');
  }) as typeof fetch;

  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-forge.mjs')], {
      cwd: ROOT,
      stdio: 'pipe',
    });

    assert.equal(fs.existsSync(OUT_FILE), true);
    assert.equal(fs.existsSync(OUT_PKG), true);
    assert.equal(fs.existsSync(path.join(OUT_DIR, 'index.html')), false);

    const pkg = JSON.parse(fs.readFileSync(OUT_PKG, 'utf8')) as { type?: string };
    assert.deepEqual(pkg, { type: 'commonjs' });

    // Force fresh CommonJS require of the bundled artifact
    delete require.cache[require.resolve(OUT_FILE)];
    const bundled = require(OUT_FILE) as {
      handler?: (req: unknown) => Promise<unknown>;
      createForgeEntry?: unknown;
    };

    assert.equal(typeof bundled.handler, 'function');
    assert.equal(typeof bundled.createForgeEntry, 'function');

    // Missing/incomplete Jira context fails closed with INVALID_CONTEXT
    const invalidContextRes = (await bundled.handler!({
      call: { functionKey: 'getDashboardData', payload: { projectKey: 'ENG' } },
      context: {},
    })) as { ok: boolean; error?: { code: string; message: string } };
    assert.equal(invalidContextRes.ok, false);
    assert.equal(invalidContextRes.error?.code, 'INVALID_CONTEXT');

    // Mismatched projectKey rejected with INVALID_INPUT
    const mismatchRes = (await bundled.handler!({
      call: { functionKey: 'getDashboardData', payload: { projectKey: 'OTHER' } },
      context: { extension: { project: { key: 'ENG' } } },
    })) as { ok: boolean; error?: { code: string; message: string } };
    assert.equal(mismatchRes.ok, false);
    assert.equal(mismatchRes.error?.code, 'INVALID_INPUT');
    assert.equal(mismatchRes.error?.message.includes('OTHER'), false);

    // Unknown write resolver key rejected by bundled @forge/resolver
    await assert.rejects(
      () =>
        bundled.handler!({
          call: { functionKey: 'deleteIssue', payload: { projectKey: 'ENG' } },
          context: { extension: { project: { key: 'ENG' } } },
        }),
      /no definition for/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
