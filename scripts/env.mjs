import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const cache = 'D:/AetherDesk/storage/cache';
mkdirSync(cache + '/tmp', { recursive: true });
const env = {
  ...process.env,
  TEMP: cache + '/tmp',
  TMP: cache + '/tmp',
  npm_config_cache: cache + '/npm',
  ELECTRON_CACHE: cache + '/electron',
  ELECTRON_BUILDER_CACHE: cache + '/electron-builder',
  PLAYWRIGHT_BROWSERS_PATH: cache + '/playwright',
};
delete env.ELECTRON_RUN_AS_NODE;
const command = process.argv[2];
const args =
  command === 'package'
    ? ['node_modules/electron-builder/out/cli/cli.js', '--win', '--config', 'electron-builder.yml']
    : ['scripts/' + command + '.mjs'];
const child = spawn(process.execPath, args, { env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
