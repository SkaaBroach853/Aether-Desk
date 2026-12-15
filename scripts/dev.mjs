import { spawn } from 'node:child_process';
import { build } from 'esbuild';
await build({
  entryPoints: ['apps/desktop/electron/main.ts'],
  outfile: 'apps/desktop/dist-electron/main.cjs',
  platform: 'node',
  format: 'cjs',
  bundle: true,
  external: ['electron', 'node:sqlite'],
});
await build({
  entryPoints: ['apps/desktop/electron/preload.ts'],
  outfile: 'apps/desktop/dist-electron/preload.cjs',
  platform: 'node',
  format: 'cjs',
  bundle: true,
  external: ['electron'],
});
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1'], {
  stdio: 'inherit',
});
for (let n = 0; n < 100; n++) {
  try {
    await fetch('http://127.0.0.1:5173');
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}
const electronEnv = { ...process.env, AETHER_DEV_URL: 'http://127.0.0.1:5173' };
delete electronEnv.ELECTRON_RUN_AS_NODE;
const electron = spawn('node_modules/electron/dist/electron.exe', ['.'], {
  stdio: 'inherit',
  env: electronEnv,
});
electron.on('exit', () => {
  vite.kill();
  process.exit();
});
process.on('SIGINT', () => {
  electron.kill();
  vite.kill();
});
