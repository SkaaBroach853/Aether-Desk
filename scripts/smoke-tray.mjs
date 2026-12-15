import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
const env = {
  ...process.env,
  AETHER_STORAGE: 'D:/AetherDesk/storage/cache/tray-smoke-' + Date.now(),
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.AETHER_TEST;
const app = await electron.launch({
  executablePath: 'D:/AetherDesk/Application/Aether Desk.exe',
  args: [],
  env,
});
try {
  const page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Make room for what matters.' }).waitFor();
  const registered = await app.evaluate(({ globalShortcut }) =>
    [
      'Control+Alt+N',
      'Control+Alt+V',
      'Control+Alt+A',
      'Control+Alt+S',
      'Control+Alt+B',
      'Control+Alt+P',
      'Control+Alt+C',
      'Control+Alt+F',
      'Control+Alt+I',
      'Control+Alt+Space',
    ].map((key) => ({ key, registered: globalShortcut.isRegistered(key) })),
  );
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await page.waitForTimeout(200);
  const hidden = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    return !!w && !w.isDestroyed() && !w.isVisible();
  });
  if (!hidden) throw Error('Close-to-tray did not retain a hidden workspace');
  const result = { executedAt: new Date().toISOString(), closeToTray: true, shortcuts: registered };
  fs.writeFileSync('storage/logs/tray-smoke.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await app.close();
}
