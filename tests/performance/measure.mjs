import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const storage = 'D:/AetherDesk/storage/cache/performance-' + Date.now();
const env = { ...process.env, AETHER_TEST: '1', AETHER_STORAGE: storage };
delete env.ELECTRON_RUN_AS_NODE;
const started = performance.now();
const app = await electron.launch({
  executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
  args: ['.'],
  env,
});
try {
  const page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Make room for what matters.' }).waitFor();
  const readyMs = performance.now() - started;
  const operations = await page.evaluate(async () => {
    const samples = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      await window.aether.create('classic', {
        title: 'Measured note ' + i,
        text: 'A local performance measurement with a real SQLite transaction.',
      });
      samples.push(performance.now() - start);
    }
    const start = performance.now();
    const data = await window.aether.snapshot();
    const snapshotMs = performance.now() - start;
    samples.sort((a, b) => a - b);
    return {
      noteCount: data.notes.length,
      createMedianMs: samples[50],
      createP95Ms: samples[95],
      snapshotMs,
    };
  });
  await page.waitForTimeout(2000);
  await app.evaluate(({ app }) => app.getAppMetrics());
  await page.waitForTimeout(5000);
  const metrics = await app.evaluate(({ app }) =>
    app.getAppMetrics().map((p) => ({
      type: p.type,
      cpuPercent: p.cpu.percentCPUUsage,
      workingSetKB: p.memory.workingSetSize,
      privateKB: p.memory.privateBytes,
    })),
  );
  const frames = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const times = [];
        let prev = performance.now();
        function frame(now) {
          times.push(now - prev);
          prev = now;
          if (times.length < 120) requestAnimationFrame(frame);
          else
            resolve({
              frameCount: times.length,
              meanFrameMs: times.reduce((a, b) => a + b, 0) / times.length,
              maxFrameMs: Math.max(...times),
            });
        }
        requestAnimationFrame(frame);
      }),
  );
  const report = {
    measuredAt: new Date().toISOString(),
    environment: await app.evaluate(() => ({
      electron: process.versions.electron,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
    })),
    readyMs,
    ...operations,
    idleSampleSeconds: 5,
    metrics,
    frames,
    note: 'Single Windows 10 workstation sample. CPU is a five-second sample after an initial baseline API call, not a sustained idle benchmark. rAF measures frame scheduling in the active workspace, not cinematic effect FPS.',
  };
  fs.writeFileSync('storage/logs/performance.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await app.close();
}
