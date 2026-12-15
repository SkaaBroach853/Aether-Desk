import { copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
copyFileSync('assets/icons/logo.png', 'apps/browser-extension/icon.png');
const result = spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    "Compress-Archive -Path 'D:\\AetherDesk\\apps\\browser-extension\\*' -DestinationPath 'D:\\AetherDesk\\release\\AetherDesk-Chrome-Extension.zip' -Force",
  ],
  { stdio: 'inherit', windowsHide: true },
);
process.exitCode = result.status ?? 1;
