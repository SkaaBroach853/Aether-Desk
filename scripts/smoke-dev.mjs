import { spawn } from 'node:child_process';
import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let output = '';
server.stdout.on('data', (d) => (output += d));
server.stderr.on('data', (d) => (output += d));
let app;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error(output);
    try {
      const response = await fetch('http://127.0.0.1:5173');
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw Error('Vite did not become available. ' + output);
  const env = {
    ...process.env,
    AETHER_TEST: '1',
    AETHER_STORAGE: 'D:/AetherDesk/storage/cache/dev-smoke-' + Date.now(),
    AETHER_DEV_URL: 'http://127.0.0.1:5173',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
    args: ['.'],
    env,
  });
  const page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Make room for what matters.' }).waitFor();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note title', { exact: true }).fill('Development server verified');
  const notes = (await page.evaluate(() => window.aether.snapshot())).notes;
  if (!notes.some((n) => n.title === 'Development server verified'))
    throw Error('Development edit was not saved');
  fs.writeFileSync(
    'storage/logs/development-smoke.json',
    JSON.stringify(
      { passed: true, origin: page.url(), executedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log('Vite development UI and native persistence passed.');
} finally {
  if (app) await app.close();
  server.kill();
}
