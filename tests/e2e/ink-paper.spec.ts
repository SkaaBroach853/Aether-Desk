import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
let app: ElectronApplication;
test.afterEach(async () => {
  if (app) await app.close();
});
async function launch() {
  const env: Record<string, string | undefined> = {
    ...process.env,
    AETHER_TEST: '1',
    AETHER_STORAGE: 'D:/AetherDesk/storage/cache/ink-paper-' + Date.now(),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath:
      process.env.AETHER_PACKAGED || path.resolve('node_modules/electron/dist/electron.exe'),
    args: process.env.AETHER_PACKAGED ? [] : ['.'],
    env: env as Record<string, string>,
  });
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'New note', exact: true }).waitFor();
  return page;
}
async function float(page: Page, id: string) {
  await page.evaluate((id) => window.aether.openNote(id), id);
  await expect.poll(() => app.windows().some((p) => p.url().includes('note=' + id))).toBe(true);
  const floating = app.windows().find((p) => p.url().includes('note=' + id))!;
  await floating.getByLabel('Note title', { exact: true }).waitFor();
  return floating;
}
async function draw(page: Page, offset = 0) {
  const box = (await page.getByLabel('Aether Ink drawing surface').boundingBox())!;
  await page.mouse.move(box.x + 45, box.y + 40 + offset);
  await page.mouse.down();
  await page.mouse.move(box.x + 230, box.y + 85 + offset, { steps: 22 });
  await page.mouse.up();
  return box;
}
test('regular floating note renders visible ink, scrolls, saves and exposes compact settings', async () => {
  const page = await launch();
  const note = await page.evaluate(() =>
    window.aether.create('classic', { title: 'Real visible ink', width: 400, height: 550 }),
  );
  let floating = await float(page, note.id);
  await expect(floating.locator('.ad-note-header > button')).toHaveCount(4);
  await floating.getByLabel('Toggle Aether Ink').click();
  await expect(floating.getByLabel('Toggle Aether Ink')).toHaveAttribute('aria-pressed', 'true');
  const box = await draw(floating);
  const png = await floating.screenshot({
    clip: { x: box.x + 35, y: box.y + 25, width: 210, height: 90 },
  });
  const dark = await floating.evaluate(async (base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] < 90 && pixels[i + 1] < 110 && pixels[i + 2] < 100) dark++;
    return dark;
  }, png.toString('base64'));
  expect(dark).toBeGreaterThan(150);
  await draw(floating, 35);
  await draw(floating, 70);
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.ink.length,
        note.id,
      ),
    )
    .toBe(3);
  await floating.getByLabel('Undo ink', { exact: true }).click();
  await expect(floating.locator('.ad-ink-surface > path')).toHaveCount(2);
  await floating.getByLabel('Redo ink', { exact: true }).click();
  await floating.getByLabel('Toggle Aether Ink').click();
  await floating
    .locator('.ad-prose')
    .fill(Array.from({ length: 45 }, (_, i) => 'Line ' + i).join('\n'));
  await floating.getByLabel('Toggle Aether Ink').click();
  await floating.locator('.ad-note-body').evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  const surface = (await floating.getByLabel('Aether Ink drawing surface').boundingBox())!;
  const body = (await floating.locator('.ad-note-body').boundingBox())!;
  expect(surface.height).toBeGreaterThan(body.height * 2);
  await expect(floating.getByLabel('Ink tool', { exact: true })).toBeInViewport();
  await floating.mouse.move(body.x + 60, body.y + 30);
  await floating.mouse.down();
  await floating.mouse.move(body.x + 230, body.y + 70, { steps: 18 });
  await floating.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(
        async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.ink.length,
        note.id,
      ),
    )
    .toBe(4);
  await floating.getByLabel('Close note', { exact: true }).click();
  await expect.poll(() => floating.isClosed()).toBe(true);
  floating = await float(page, note.id);
  await expect(floating.locator('.ad-ink-surface > path')).toHaveCount(4);
  await floating.getByLabel('Note settings', { exact: true }).click();
  await floating.getByLabel('Paper appearance', { exact: true }).click();
  await floating.getByLabel('Paper color #cde7d8', { exact: true }).click();
  await floating.keyboard.press('Escape');
  await expect(floating.getByLabel('Note settings', { exact: true })).toBeFocused();
  await expect(floating.getByLabel('Sticky note settings', { exact: true })).toHaveCount(0);
  await floating.screenshot({ path: 'storage/logs/ink-fixed.png' });
});
test('native paper fall bends the ink texture over a transparent desktop background', async () => {
  const page = await launch();
  const note = await page.evaluate(() =>
    window.aether.create('classic', {
      title: 'Paper with ink </script>',
      pinned: true,
      x: 100,
      y: 100,
      width: 360,
      height: 440,
    }),
  );
  const floating = await float(page, note.id);
  await floating.getByLabel('Toggle Aether Ink').click();
  await floating.getByLabel('Ink color', { exact: true }).fill('#bb174e');
  await draw(floating);
  await app.evaluate(async ({ BrowserWindow, screen }) => {
    const display = screen.getPrimaryDisplay();
    const background = new BrowserWindow({
      ...display.bounds,
      frame: false,
      backgroundColor: '#19557f',
      title: 'Paper transparency test',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    await background.loadURL(
      'data:text/html,<style>html,body{margin:0;width:100%;height:100%;background:repeating-conic-gradient(%2319557f%200%2025%25,%233581a4%200%2050%25)%200%200/80px%2080px}</style>',
    );
    (globalThis as any).__paperBackdrop = background;
    background.setAlwaysOnTop(true);
    background.show();
    background.moveTop();
    if (!background.isVisible()) throw Error('Transparency test background is not visible');
  });
  await floating.getByTestId('note-grip').click({ clickCount: 3, delay: 90 });
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((w) => w.getTitle() === 'Aether Paper Fall'),
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      app
        .windows()
        .some((p) => p.url().startsWith('data:text/html') && p.url().includes('sha256-')),
    )
    .toBe(true);
  const overlay = app
    .windows()
    .find((p) => p.url().startsWith('data:text/html') && p.url().includes('sha256-'))!;
  await expect(overlay.locator('canvas')).toHaveAttribute('data-elapsed', /\d/);
  await overlay.evaluate(async () => {
    const w = window as any;
    await w.__paperReady;
    w.__paperController.dispose();
    w.__paperController.draw(1);
  });
  const rgba = await overlay.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    return Array.from(canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data);
  });
  expect(rgba[3]).toBe(0);
  const coloredInk = await overlay.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 120 && pixels[i + 1] < 70 && pixels[i + 2] < 140 && pixels[i + 3] > 150)
        count++;
    return count;
  });
  expect(coloredInk).toBeGreaterThan(100);
  const native = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Aether Paper Fall')!;
    return {
      background: w.getBackgroundColor(),
      focusable: w.isFocusable(),
      bounds: w.getBounds(),
    };
  });
  // Electron's getter returns RGB on this Windows build. Test actual desktop compositing below.
  expect(native.background.toLowerCase()).not.toBe('#ffffff');
  expect(native.focusable).toBe(false);
  const capture = await app.evaluate(async ({ desktopCapturer, screen }) => {
    const display = screen.getPrimaryDisplay();
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: display.size,
    });
    return sources
      .find((s) => s.display_id === String(display.id))!
      .thumbnail.toPNG()
      .toString('base64');
  });
  const screenPng = Buffer.from(capture, 'base64');
  fs.writeFileSync('storage/logs/paper-desktop.png', screenPng);
  const pixel = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(10, 10, 1, 1).data);
  }, capture);
  expect(pixel[2]).toBeGreaterThan(pixel[0] + 30); // blue background shows through the native overlay
  const visiblePaperInk = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 120 && pixels[i + 1] < 70 && pixels[i + 2] < 140) count++;
    return count;
  }, capture);
  expect(visiblePaperInk).toBeGreaterThan(100);
  const overlayPng = await overlay.screenshot({ omitBackground: true });
  fs.writeFileSync('storage/logs/paper-overlay.png', overlayPng);
  expect(
    await page.evaluate(
      async (id) => (await window.aether.snapshot()).notes.find((n) => n.id === id)?.status,
      note.id,
    ),
  ).toBe('trash');
  await page.evaluate((id) => window.aether.restore(id), note.id);
  await expect.poll(() => overlay.isClosed()).toBe(true);
});
