import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const executable =
  process.env.AETHER_PACKAGED || 'D:/AetherDesk/release/win-unpacked/Aether Desk.exe';
if (!fs.existsSync(executable)) throw Error('Build the Windows package first.');
const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test'], {
  stdio: 'inherit',
  env: { ...process.env, AETHER_PACKAGED: executable },
});
process.exitCode = result.status ?? 1;
