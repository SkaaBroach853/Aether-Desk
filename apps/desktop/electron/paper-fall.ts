import { BrowserWindow, screen } from 'electron';
import { createHash } from 'node:crypto';
import {
  paperFallState,
  renderPaperFall,
  type PaperFallOptions,
} from '../../../packages/physics/paper';
import type { Note } from '../../../packages/shared/types';

export async function showPaperFall(source: BrowserWindow, note: Note, cinematic: boolean) {
  const bounds = source.getBounds();
  const display = screen.getDisplayMatching(bounds).bounds;
  let image: string | undefined;
  try {
    await source.webContents.executeJavaScript(`new Promise(resolve => {
      document.body.classList.add('paper-capture');
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
    })`);
    // Let the compositor present the chrome-free paper before copying its texture.
    await new Promise((resolve) => setTimeout(resolve, 100));
    image = (await source.webContents.capturePage()).toDataURL();
  } catch {
    /* The text texture below keeps deletion usable if capture fails. */
  }
  const options: PaperFallOptions = {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x - display.x + bounds.width / 2,
    y: bounds.y - display.y + bounds.height / 2,
    viewportWidth: display.width,
    viewportHeight: display.height,
    cinematic,
    image,
    color: note.color,
    title: note.title,
    text: [note.text, ...note.tasks.map((t) => t.text)].join('\n'),
  };
  const overlay = new BrowserWindow({
    ...display,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'Aether Paper Fall',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const config = JSON.stringify(options)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const script = `window.__paperReady = (${renderPaperFall.toString()})(document.querySelector('canvas'),${config},${paperFallState.toString()}).then(controller => window.__paperController = controller);`;
  const hash = createHash('sha256').update(script).digest('base64');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><style>html,body{margin:0;background:transparent!important;overflow:hidden}canvas{display:block;background:transparent;pointer-events:none}</style></head><body><canvas aria-label="Falling paper"></canvas><script>${script}</script></body></html>`;
  try {
    await overlay.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await overlay.webContents.executeJavaScript('window.__paperReady.then(() => true)');
    source.hide();
    overlay.showInactive();
    overlay.moveTop();
    await overlay.webContents.executeJavaScript('window.__paperController.start()');
    const timeout = setTimeout(
      () => {
        if (!overlay.isDestroyed()) overlay.close();
      },
      paperFallState(0, options).duration * 1000 + 100,
    );
    overlay.once('closed', () => clearTimeout(timeout));
  } catch (error) {
    overlay.destroy();
    throw error;
  }
  return overlay;
}
