import { it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { Repository } from '../../apps/desktop/electron/repository';
it('recovers committed WAL content after a forcibly terminated writer', () => {
  const root = fs.mkdtempSync('D:/AetherDesk/storage/cache/crash-'),
    script = path.join(root, 'writer.mjs');
  fs.writeFileSync(
    script,
    `import{Repository}from ${JSON.stringify(pathToFileURL(path.resolve('apps/desktop/electron/repository.ts')).href)};import fs from'node:fs';const r=new Repository(${JSON.stringify(root)});const n=r.create('classic',{text:'Committed before forced termination'});fs.writeFileSync(${JSON.stringify(path.join(root, 'note-id'))},n.id);process.kill(process.pid,'SIGKILL');`,
  );
  const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
    cwd: path.resolve('.'),
    windowsHide: true,
    encoding: 'utf8',
  });
  expect(result.status).not.toBe(0);
  expect(fs.existsSync(path.join(root, 'note-id'))).toBe(true);
  const repo = new Repository(root);
  try {
    const id = fs.readFileSync(path.join(root, 'note-id'), 'utf8');
    expect(repo.snapshot().notes.find((n) => n.id === id)?.text).toBe(
      'Committed before forced termination',
    );
  } finally {
    repo.close();
  }
  const resolved = path.resolve(root);
  if (!resolved.startsWith(path.resolve('D:/AetherDesk/storage/cache') + path.sep))
    throw Error('Unsafe cleanup');
  fs.rmSync(root, { recursive: true, force: true });
});
