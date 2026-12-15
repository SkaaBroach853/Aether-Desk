import { it, expect } from 'vitest';
import { zipFiles } from '../../packages/shared/zip';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
it('opens the attachment archive with an independent standard ZIP reader', () => {
  const file = 'D:/AetherDesk/storage/cache/zip-interop.zip';
  fs.writeFileSync(
    file,
    zipFiles([
      { name: 'AetherDesk.json', data: Buffer.from('{"notes":[]}') },
      { name: 'attachments/example.txt', data: Buffer.from('Unicode ✓ paper') },
    ]),
  );
  const output = execFileSync(
    'python',
    [
      '-c',
      'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;assert z.read("attachments/example.txt").decode("utf-8")=="Unicode ✓ paper";print(len(z.namelist()))',
      file,
    ],
    { encoding: 'utf8' },
  );
  expect(output.trim()).toBe('2');
  fs.unlinkSync(file);
});
