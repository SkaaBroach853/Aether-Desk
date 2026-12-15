import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
let app: ElectronApplication;
const storage = 'D:/AetherDesk/storage/cache/e2e-data-' + Date.now();
function env() {
  const e: Record<string, string | undefined> = {
    ...process.env,
    AETHER_TEST: '1',
    AETHER_STORAGE: storage,
  };
  delete e.ELECTRON_RUN_AS_NODE;
  return e as Record<string, string>;
}
test.afterEach(async () => {
  if (app) await app.close();
});
test('attachment, readable and encrypted export, backup restoration, native bounds and shortcut registration', async () => {
  fs.mkdirSync(storage, { recursive: true });
  const attachment = path.join(storage, 'test-attachment.txt');
  fs.writeFileSync(attachment, 'A managed attachment.');
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env: env(),
  });
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'New note', exact: true }).waitFor();
  await app.evaluate(
    ({ dialog }, args) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [args.attachment] });
      dialog.showSaveDialog = async (options: any) => ({
        canceled: false,
        filePath: args.storage + '/export.' + String(options.defaultPath).split('.').at(-1),
      });
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
    },
    { storage, attachment },
  );
  const n = await page.evaluate(() =>
    window.aether.create('classic', {
      title: 'Portable thoughts',
      text: 'Readable exported content',
      html: '<p>Readable exported content</p>',
    }),
  );
  await page.evaluate((id) => window.aether.attach(id), n.id);
  expect((await page.evaluate(() => window.aether.snapshot())).notes[0].attachments).toHaveLength(
    1,
  );
  for (const format of ['json', 'txt', 'md', 'pdf', 'png', 'zip']) {
    const file = await page.evaluate(({ format, id }) => window.aether.exportNotes(format, [id]), {
      format,
      id: n.id,
    });
    expect(file).toBeTruthy();
    expect(fs.statSync(file!).size).toBeGreaterThan(30);
  }
  expect(fs.readFileSync(path.join(storage, 'export.txt'), 'utf8')).toContain(
    'Readable exported content',
  );
  expect(fs.readFileSync(path.join(storage, 'export.pdf')).subarray(0, 4).toString()).toBe('%PDF');
  expect(fs.readFileSync(path.join(storage, 'export.png')).subarray(1, 4).toString()).toBe('PNG');
  expect(fs.readFileSync(path.join(storage, 'export.zip')).subarray(0, 2).toString()).toBe('PK');
  const backup = await page.evaluate(() => window.aether.backup());
  await page.evaluate((id) => window.aether.update(id, { text: 'Changed after backup' }), n.id);
  await app.evaluate(({ dialog }, backup) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [backup] });
  }, backup);
  expect(await page.evaluate(() => window.aether.restoreBackup())).toBe(true);
  expect((await page.evaluate(() => window.aether.snapshot())).notes[0].text).toBe(
    'Readable exported content',
  );
  await page.evaluate((id) => window.aether.protect(id, 'a good test password'), n.id);
  await page.evaluate((id) => window.aether.windowAction('lock', id), n.id);
  await expect(page.evaluate((id) => window.aether.exportNotes('txt', [id]), n.id)).rejects.toThrow(
    /Unlock/,
  );
  await page.evaluate((id) => window.aether.unlock(id, 'a good test password'), n.id);
  const next = app.waitForEvent('window');
  await page.evaluate((id) => window.aether.openNote(id), n.id);
  const floating = await next;
  await floating.waitForLoadState();
  await floating.getByLabel('Note title', { exact: true }).waitFor();
  await page.evaluate((id) => window.aether.windowAction('collapse', id), n.id);
  expect(
    await app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('note='))
          ?.getBounds().height,
    ),
  ).toBeGreaterThanOrEqual(44);
  expect(
    await app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('note='))!
          .getBounds().height,
    ),
  ).toBeLessThanOrEqual(46);
  await page.evaluate((id) => window.aether.windowAction('collapse', id), n.id);
  await page.evaluate(
    (id) => window.aether.update(id, { x: -999999, y: -999999, pinned: true }),
    n.id,
  );
  expect(
    await app.evaluate(({ BrowserWindow, screen }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.isAlwaysOnTop())!,
        b = w.getBounds();
      return screen
        .getAllDisplays()
        .some(
          (d) =>
            b.x >= d.workArea.x && b.y >= d.workArea.y && b.x < d.workArea.x + d.workArea.width,
        );
    }),
  ).toBe(true);
  await page.evaluate(() => window.aether.settings({ shortcuts: { new: 'Control+Alt+Shift+N' } }));
  expect(
    await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Control+Alt+Shift+N')),
  ).toBe(true);
});
test('authenticated Chrome protocol accepts paired captures and rejects invalid keys', async () => {
  const token = randomBytes(32).toString('hex'),
    root = storage + '-chrome';
  fs.mkdirSync(path.join(root, 'settings'), { recursive: true });
  fs.writeFileSync(path.join(root, 'settings/browser-pairing.json'), JSON.stringify({ token }));
  const payload = {
    text: 'A paired web capture',
    title: 'An idea from the web',
    url: 'https://example.com/article',
    nonce: crypto.randomUUID(),
    timestamp: Date.now(),
  };
  const url =
    'aetherdesk://capture?token=' +
    token +
    '&data=' +
    Buffer.from(JSON.stringify(payload)).toString('base64url');
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [url] : ['.', url],
    env: { ...env(), AETHER_STORAGE: root },
  });
  const page = await app.firstWindow();
  await expect
    .poll(() => page.evaluate(async () => (await window.aether.snapshot()).notes.length))
    .toBe(1);
  expect((await page.evaluate(() => window.aether.snapshot())).notes[0].text).toContain(
    'https://example.com/article',
  );
  await app.evaluate(({ app, dialog }, url) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
    app.emit(
      'second-instance',
      {},
      ['app', url.replace(/token=[a-f0-9]+/, 'token=' + '0'.repeat(64))],
      '',
      {},
    );
  }, url);
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => window.aether.snapshot())).notes).toHaveLength(1);
});
