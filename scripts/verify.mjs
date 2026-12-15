import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const checks = [
  ['typecheck', ['node_modules/typescript/bin/tsc', '--noEmit']],
  ['build', ['scripts/env.mjs', 'build']],
  ['unit and integration', ['node_modules/vitest/vitest.mjs', 'run', '--reporter=dot']],
  ['Electron end to end', ['node_modules/@playwright/test/cli.js', 'test']],
];
const results = [];
for (const [name, args] of checks) {
  const start = performance.now();
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  results.push({
    name,
    exitCode: result.status,
    durationMs: Math.round(performance.now() - start),
  });
  fs.writeFileSync(
    'storage/logs/verification.json',
    JSON.stringify({ executedAt: new Date().toISOString(), results }, null, 2),
  );
  if (result.status !== 0) {
    process.exitCode = result.status || 1;
    break;
  }
}
