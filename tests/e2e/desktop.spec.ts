import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
let app: ElectronApplication;
const root = 'D:/AetherDesk/storage/cache/e2e-' + Date.now();
const env = Object.fromEntries(
  Object.entries({ ...process.env, AETHER_TEST: '1', AETHER_STORAGE: root }).filter(
    ([key, v]) => key !== 'ELECTRON_RUN_AS_NODE' && typeof v === 'string',
  ),
) as Record<string, string>;
test.afterEach(async () => {
  if (app) await app.close();
});

test('failed writes remain dirty, block close, retry and merge into the next edit', async () => {
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env: { ...env, AETHER_STORAGE: root + '-failure' },
  });
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'New note', exact: true }).waitFor();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  const noteId = (await page.evaluate(() => window.aether.snapshot())).notes[0].id;
  await page.locator('.ad-prose').fill('null');
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.text,
        noteId,
      ),
    )
    .toBe('null');
  await expect(page.getByLabel('Note title', { exact: true })).toBeVisible();
  const fail = () =>
    app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as any)._invokeHandlers;
      const saved = handlers?.get('aether:update');
      if (!saved) throw Error('Electron update test hook unavailable');
      (globalThis as any).__savedUpdateHandler = saved;
      ipcMain.removeHandler('aether:update');
      ipcMain.handle('aether:update', () => {
        throw Error('Simulated write failure');
      });
    });
  const restore = () =>
    app.evaluate(({ ipcMain }) => {
      const saved = (globalThis as any).__savedUpdateHandler;
      if (saved) {
        ipcMain.removeHandler('aether:update');
        ipcMain.handle('aether:update', saved);
        delete (globalThis as any).__savedUpdateHandler;
      }
    });
  try {
    await fail();
    await page.getByLabel('Note title', { exact: true }).fill('Retry this saved thought');
    await expect(page.locator('.toast')).toContainText('Save failed');
    expect(
      await page.evaluate(async () => {
        try {
          await (window as any).__aetherDrain();
          return 'saved';
        } catch {
          return 'blocked';
        }
      }),
    ).toBe('blocked');
    await expect(page.evaluate(() => window.aether.backup())).rejects.toThrow(
      /Simulated write failure/,
    );
    await restore();
    await page.locator('.toast').getByRole('button', { name: 'Retry', exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.title,
          noteId,
        ),
      )
      .toBe('Retry this saved thought');
    await fail();
    await page.getByLabel('Note title', { exact: true }).fill('Preserve the failed field');
    await expect(page.locator('.toast')).toContainText('Save failed');
    await restore();
    await page.locator('.ad-prose').fill('A later edit must include the earlier failed title.');
    await expect
      .poll(() =>
        page.evaluate(async (id) => {
          const n = (await window.aether.snapshot()).notes.find((n) => n.id === id);
          return [n?.title, n?.text];
        }, noteId),
      )
      .toEqual([
        'Preserve the failed field',
        'A later edit must include the earlier failed title.',
      ]);
    await page.getByLabel('Close note', { exact: true }).click();
    await expect(page.locator('.workspace-editor')).toHaveCount(0);
  } finally {
    await restore();
    await page.evaluate(() => (window as any).__aetherDrain());
  }
});
test('offline desktop note, editor, clipboard, floating windows, gravity, vault and relaunch', async () => {
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env,
  });
  const page = await app.firstWindow();
  page.on('pageerror', (error) => console.error('RENDERER', error.message));
  await expect(page.getByRole('heading', { name: 'Make room for what matters.' })).toBeVisible();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note title', { exact: true }).fill('An idea worth keeping');
  const prose = page.locator('.ad-prose');
  await prose.fill('A real offline note. Unicode ✓ and an original thought.');
  await page.getByLabel('Note settings', { exact: true }).click();
  await page.getByLabel('Copy note', { exact: true }).click();
  await expect
    .poll(() => page.evaluate(async () => (await window.aether.readClipboard()).text))
    .toContain('A real offline note');
  await page.getByLabel('Close note', { exact: true }).click();
  const id = await page.evaluate(async () => (await window.aether.snapshot()).notes[0].id);
  await page.evaluate(async (id) => {
    await window.aether.openNote(id);
    const second = await window.aether.create('classic', {
      title: 'Another floating thought',
      text: 'Second independent window',
    });
    await window.aether.openNote(second.id);
  }, id);
  await expect
    .poll(() =>
      app.evaluate(
        ({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('note='))
            .length,
      ),
    )
    .toBe(2);
  await expect.poll(() => app.windows().some((w) => w.url().includes('note=' + id))).toBe(true);
  const floating = app.windows().find((w) => w.url().includes('note=' + id))!;
  await floating.waitForLoadState();
  await expect(floating.getByLabel('Note title', { exact: true })).toHaveValue(
    'An idea worth keeping',
  );
  await floating.getByLabel('Pin note', { exact: true }).click();
  await expect
    .poll(() =>
      app.evaluate(
        ({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().filter((w) => w.isAlwaysOnTop()).length,
      ),
    )
    .toBe(1);
  await floating.getByLabel('Close note', { exact: true }).click();
  await page.locator('[data-note-id="' + id + '"] .note-open').click();
  await page.getByTestId('note-grip').click({ clickCount: 3, delay: 90 });
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.status,
        id,
      ),
    )
    .toBe('trash');
  await expect(
    page.getByText('Note landed in The Drop Zone. Recover it within 24 hours.'),
  ).toBeVisible();
  await page.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.status,
        id,
      ),
    )
    .toBe('active');
  await page.evaluate(async (id) => window.aether.vault(id), id);
  await page.getByRole('button', { name: 'The Aether Vault', exact: false }).first().click();
  await expect(page.locator('[data-note-id="' + id + '"]')).toBeVisible();
  await page.screenshot({ path: 'storage/logs/workspace-vault.png', fullPage: true });
  await page.evaluate(async (id) => {
    await window.aether.restore(id);
    await window.aether.create('checklist', {
      title: 'One thing at a time',
      tasks: [
        { id: crypto.randomUUID(), text: 'Build something useful', done: true },
        { id: crypto.randomUUID(), text: 'Make room to think', done: false },
      ],
      color: '#cde7d8',
    });
    await window.aether.create('sketch', {
      title: 'Lines of possibility',
      material: 'dotted',
      color: '#f2eddf',
    });
  }, id);
  await page.getByRole('button', { name: 'Aether Space', exact: false }).first().click();
  await page.screenshot({ path: 'storage/logs/workspace.png', fullPage: true });
  await app.close();
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env,
  });
  const reopened = await app.firstWindow();
  await expect(reopened.locator('[data-note-id="' + id + '"]')).toBeVisible();
  const recovered = await reopened.evaluate(
    async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id),
    id,
  );
  expect(recovered?.text).toContain('A real offline note');
  expect(recovered?.expiresAt).toBeNull();
  await reopened.evaluate((id) => window.aether.openNote(id), id);
  await expect.poll(() => app.windows().some((w) => w.url().includes('note=' + id))).toBe(true);
  const fallingWindow = app.windows().find((w) => w.url().includes('note=' + id))!;
  await fallingWindow.getByTestId('note-grip').click({ clickCount: 3, delay: 90 });
  await expect
    .poll(() =>
      reopened.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.status,
        id,
      ),
    )
    .toBe('trash');
  await expect.poll(() => fallingWindow.isClosed()).toBe(true);
  await reopened.bringToFront();
  await reopened.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .poll(() =>
      reopened.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.status,
        id,
      ),
    )
    .toBe('active');
  fs.writeFileSync(
    'storage/logs/e2e-result.json',
    JSON.stringify(
      {
        root,
        notes: (await reopened.evaluate(() => window.aether.snapshot())).notes.length,
        passed: true,
      },
      null,
      2,
    ),
  );
});
test('ink, deliberate task gesture, clipboard cut undo, sanitization and renderer isolation', async () => {
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env: { ...env, AETHER_STORAGE: root + '-ink' },
  });
  const page = await app.firstWindow();
  await expect(page.getByRole('button', { name: 'New note', exact: true })).toBeVisible();
  const n = await page.evaluate(() =>
    window.aether.create('sketch', {
      title: 'Aether Ink test',
      color: '#f2eddf',
      material: 'dotted',
    }),
  );
  await page.locator('[data-note-id="' + n.id + '"] .note-open').click();
  const surface = page.getByLabel('Aether Ink drawing surface');
  const rect = (await surface.boundingBox())!;
  await page.mouse.move(rect.x + 70, rect.y + 55);
  await page.mouse.down();
  for (let i = 0; i < 25; i++)
    await page.mouse.move(rect.x + 70 + i * 7, rect.y + 55 + Math.sin(i / 4) * 20);
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.ink.length,
        n.id,
      ),
    )
    .toBe(1);
  await page.getByLabel('Undo ink', { exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.ink.length,
        n.id,
      ),
    )
    .toBe(0);
  await page.getByLabel('Redo ink', { exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.ink.length,
        n.id,
      ),
    )
    .toBe(1);
  await page.getByLabel('Close note', { exact: true }).click();
  const c = await page.evaluate(() =>
    window.aether.create('checklist', {
      title: 'Intentional gesture',
      tasks: [{ id: crypto.randomUUID(), text: 'A tick made by hand', done: false }],
    }),
  );
  await page.locator('[data-note-id="' + c.id + '"] .note-open').click();
  await page.getByLabel('Toggle Aether Ink').click();
  await page.getByLabel('Ink tool', { exact: true }).selectOption('gesture');
  const row = (await page.locator('.ad-task').boundingBox())!,
    x = row.x + 70,
    y = row.y + row.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 0; i < 10; i++) await page.mouse.move(x + i * 2, y + i * 1.6);
  for (let i = 0; i < 20; i++) await page.mouse.move(x + 20 + i * 3, y + 16 - i * 2.4);
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) =>
          (await window.aether.snapshot()).notes.find((n) => n.id === id)?.tasks[0].done,
        c.id,
      ),
    )
    .toBe(true);
  await page.getByLabel('Close note', { exact: true }).click();
  const t = await page.evaluate(() =>
    window.aether.create('classic', {
      title: 'Clipboard safety',
      html: '<p>Keep this original content</p><img src="x" onerror="window.injected=true"><script>window.injected=true</script>',
      text: 'Keep this original content',
    }),
  );
  await page.locator('[data-note-id="' + t.id + '"] .note-open').click();
  expect(
    await page.evaluate(() => ({
      node: typeof (window as any).require,
      process: typeof (window as any).process,
      injected: (window as any).injected,
    })),
  ).toEqual({ node: 'undefined', process: 'undefined', injected: undefined });
  const content = page.locator('.ad-prose');
  await content.click();
  await page.keyboard.press('Control+A');
  await page.getByLabel('Note settings', { exact: true }).click();
  await page.getByLabel('Cut selection or note', { exact: true }).click();
  await expect
    .poll(() => page.evaluate(async () => (await window.aether.readClipboard()).text))
    .toContain('Keep this original content');
  await page.getByLabel('Undo', { exact: true }).click();
  await expect(content).toContainText('Keep this original content');
  await page.screenshot({ path: 'storage/logs/editor.png' });
});
