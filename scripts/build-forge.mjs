/**
 * scripts/build-forge.mjs
 * ----------------------------------------------------------------------------
 * Manual Atlassian Forge backend bundler (bundler: manual@2026).
 *
 * - Uses the already-installed `esbuild` package (zero new dependencies).
 * - Bundles `src/index.ts` -> `backend/dist/index.js` as CommonJS for Node 26.
 * - Never touches Vite's frontend output directory (`dist/`).
 * - Verifies all remaining external imports are Node.js built-ins only.
 * - Writes `backend/dist/package.json` with `{"type":"commonjs"}`.
 * - Fails the build on any esbuild error or warning.
 */

import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const ENTRY_POINT = path.join(rootDir, 'src', 'index.ts');
const OUT_DIR = path.join(rootDir, 'backend', 'dist');
const OUT_FILE = path.join(OUT_DIR, 'index.js');
const OUT_PKG = path.join(OUT_DIR, 'package.json');

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((mod) => `node:${mod}`),
]);

async function buildForgeBackend() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const result = await esbuild.build({
    entryPoints: [ENTRY_POINT],
    outfile: OUT_FILE,
    bundle: true,
    platform: 'node',
    target: 'node26',
    format: 'cjs',
    metafile: true,
    logLevel: 'silent',
  });

  if (result.errors.length > 0 || result.warnings.length > 0) {
    const formattedErrors = await esbuild.formatMessages(result.errors, {
      kind: 'error',
      color: false,
    });
    const formattedWarnings = await esbuild.formatMessages(result.warnings, {
      kind: 'warning',
      color: false,
    });
    for (const msg of [...formattedErrors, ...formattedWarnings]) {
      console.error(msg);
    }
    throw new Error(
      `Forge backend build failed with ${result.errors.length} error(s) and ${result.warnings.length} warning(s).`
    );
  }

  // Ensure ONLY Node.js built-ins remain external (zero missing npm dependencies).
  const unexpectedExternals = new Set();
  for (const input of Object.values(result.metafile.inputs)) {
    for (const imp of input.imports) {
      if (imp.external && !NODE_BUILTINS.has(imp.path)) {
        unexpectedExternals.add(imp.path);
      }
    }
  }
  if (unexpectedExternals.size > 0) {
    throw new Error(
      `Unexpected non-builtin external imports in Forge bundle: ${Array.from(unexpectedExternals).join(', ')}`
    );
  }

  // Guarantee Node treats `backend/dist/index.js` as CommonJS inside `"type": "module"` repos.
  fs.writeFileSync(OUT_PKG, '{"type":"commonjs"}\n', 'utf8');

  const sizeBytes = fs.statSync(OUT_FILE).size;
  const externalList = Array.from(
    new Set(
      Object.values(result.metafile.inputs)
        .flatMap((i) => i.imports)
        .filter((imp) => imp.external)
        .map((imp) => imp.path)
    )
  ).sort();

  console.log(
    `Built Forge backend bundle: backend/dist/index.js (${sizeBytes} bytes, externals: ${externalList.join(', ') || 'none'})`
  );
}

buildForgeBackend().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Forge backend build failed.');
  process.exitCode = 1;
});
