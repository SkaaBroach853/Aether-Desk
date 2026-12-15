import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('apps/desktop/dist-electron', { recursive: true });
await build({
  entryPoints: ['apps/desktop/electron/main.ts'],
  outfile: 'apps/desktop/dist-electron/main.cjs',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
  external: ['electron', 'node:sqlite'],
  sourcemap: true,
});
await build({
  entryPoints: ['apps/desktop/electron/preload.ts'],
  outfile: 'apps/desktop/dist-electron/preload.cjs',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
  external: ['electron'],
});
const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
