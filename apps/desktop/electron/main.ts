import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { zipFiles } from '../../../packages/shared/zip';
import { getStroke } from 'perfect-freehand';
import { Repository } from './repository';
import { magneticSnap } from '../../../packages/physics';
import type { Note, Settings } from '../../../packages/shared/types';

const startup = performance.now();
const root = process.env.AETHER_STORAGE || 'D:\\AetherDesk\\storage';
if (!/^[dD]:[\\/]/.test(root)) throw new Error('Aether Desk storage must be on D drive.');
for (const dir of [
  'database',
  'notes',
  'attachments',
  'clipboard',
  'vault',
  'trash',
  'backups',
  'settings',
  'logs',
  'cache',
  'cache/tmp',
  'cache/userData',
])
  fs.mkdirSync(path.join(root, dir), { recursive: true });
app.setPath('userData', path.join(root, 'cache/userData'));
app.setPath('sessionData', path.join(root, 'cache/session'));
app.setPath('temp', path.join(root, 'cache/tmp'));
app.setPath('logs', path.join(root, 'logs'));
app.setAppUserModelId('com.aadityadevadiga.aetherdesk');
const log = (message: string) =>
  fs.appendFileSync(path.join(root, 'logs/app.log'), `${new Date().toISOString()} ${message}\n`);
let repo: Repository;
let main: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let hiding = false;
let draining = false;
const closedSafely = new Set<number>();
const layoutFile = path.join(root, 'settings/desktop-windows.json');
function saveLayout() {
  fs.writeFileSync(layoutFile, JSON.stringify([...notes.keys()]));
}
async function drainWindow(w: BrowserWindow) {
  if (!w.isDestroyed() && !w.webContents.isLoading())
    await w.webContents.executeJavaScript(
      'window.__aetherDrain ? window.__aetherDrain().then(()=>true) : true',
    );
}
async function requestQuit() {
  if (draining) return;
  draining = true;
  try {
    await Promise.all(BrowserWindow.getAllWindows().map(drainWindow));
    saveLayout();
    quitting = true;
    app.quit();
  } catch (e) {
    draining = false;
    log('Save before quit failed: ' + String(e));
    dialog.showErrorBox(
      'A note could not be saved',
      'Aether Desk stayed open so you can retry saving. ' + String(e),
    );
  }
}
const notes = new Map<string, BrowserWindow>();
const collapsed = new Map<string, { width: number; height: number }>();
const windowIds = new Set<number>();
const timers: NodeJS.Timeout[] = [];
const icon = path.join(app.getAppPath(), 'assets/icons/app.ico');
const renderer = path.join(app.getAppPath(), 'apps/desktop/dist/index.html');
const preload = path.join(__dirname, 'preload.cjs');
const broadcast = () => {
  for (const window of BrowserWindow.getAllWindows())
    if (!window.isDestroyed()) window.webContents.send('aether:changed');
};
const id = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > 100 || !value.length)
    throw new Error('Invalid note identifier');
  return value;
};
async function readClip() {
  const text = await clipboard.readText();
  let html = '';
  for (const item of await clipboard.read())
    if (item.types.includes('text/html')) {
      const blob = await item.getType('text/html');
      if (blob instanceof Blob) html = await blob.text();
      break;
    }
  return { text, html };
}
const obj = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid request');
  if (JSON.stringify(value).length > 8_000_000) throw new Error('Request is too large');
  return value as Record<string, unknown>;
};

export function recoverBounds(
  note: Pick<Note, 'x' | 'y' | 'width' | 'height'>,
  areas: { x: number; y: number; width: number; height: number }[],
) {
  const width = Math.max(280, Math.min(1000, Number(note.width) || 340));
  const height = Math.max(180, Math.min(1200, Number(note.height) || 420));
  const nearest =
    areas.find(
      (a) =>
        note.x < a.x + a.width &&
        note.x + width > a.x &&
        note.y < a.y + a.height &&
        note.y + height > a.y,
    ) || areas[0];
  return {
    x: Math.round(
      Math.max(
        nearest.x,
        Math.min(note.x || nearest.x, nearest.x + nearest.width - Math.min(width, nearest.width)),
      ),
    ),
    y: Math.round(
      Math.max(
        nearest.y,
        Math.min(
          note.y || nearest.y,
          nearest.y + nearest.height - Math.min(height, nearest.height),
        ),
      ),
    ),
    width: Math.min(width, nearest.width),
    height: Math.min(height, nearest.height),
  };
}
function secure(window: BrowserWindow) {
  const trustedId = window.webContents.id;
  windowIds.add(trustedId);
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL();
    if (url !== current) {
      event.preventDefault();
      openExternal(url);
    }
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.on('render-process-gone', (_, details) =>
    log('Renderer stopped: ' + details.reason),
  );
  window.on('closed', () => windowIds.delete(trustedId));
}
function openExternal(url: string) {
  try {
    const u = new URL(url);
    if (['https:', 'http:', 'mailto:'].includes(u.protocol)) void shell.openExternal(u.href);
  } catch {
    /* Invalid links are ignored. */
  }
}
function load(window: BrowserWindow, noteId?: string) {
  const url = process.env.AETHER_DEV_URL;
  if (url && url === 'http://127.0.0.1:5173')
    void window.loadURL(url + (noteId ? '/?note=' + encodeURIComponent(noteId) : '/'));
  else void window.loadFile(renderer, noteId ? { query: { note: noteId } } : undefined);
}
function showMain(command?: string) {
  if (!main || main.isDestroyed()) {
    main = new BrowserWindow({
      width: 1380,
      height: 900,
      minWidth: 900,
      minHeight: 640,
      show: false,
      backgroundColor: '#f7f7f2',
      title: 'Aether Desk',
      icon,
      autoHideMenuBar: true,
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: true,
      },
    });
    secure(main);
    load(main);
    main.once('ready-to-show', () => {
      main?.show();
      if (command) main?.webContents.send('aether:command', command);
      log('Workspace ready in ' + Math.round(performance.now() - startup) + ' ms');
    });
    main.on('close', (event) => {
      if (quitting || !main || closedSafely.has(main.id)) return;
      event.preventDefault();
      if (repo.settings().minimizeToTray && tray) {
        main.hide();
        return;
      }
      const w = main;
      void drainWindow(w)
        .then(() => {
          closedSafely.add(w.id);
          w.close();
        })
        .catch((e) => dialog.showErrorBox('Could not save before closing', String(e)));
    });
    main.on('closed', () => {
      main = null;
    });
  } else {
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    if (command) main.webContents.send('aether:command', command);
  }
}
function openNote(noteId: string) {
  const note = repo.snapshot().notes.find((n) => n.id === noteId);
  if (!note || note.status !== 'active')
    throw new Error('This note is not on the desktop. Restore it first.');
  const existing = notes.get(noteId);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }
  const bounds = recoverBounds(
    note,
    screen.getAllDisplays().map((d) => d.workArea),
  );
  const window = new BrowserWindow({
    ...bounds,
    minWidth: 280,
    minHeight: 180,
    frame: false,
    transparent: false,
    backgroundColor: note.color,
    alwaysOnTop: note.pinned,
    skipTaskbar: false,
    resizable: !note.locked,
    movable: !note.locked,
    title: note.title || 'Aether note',
    icon,
    show: false,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  notes.set(noteId, window);
  saveLayout();
  secure(window);
  load(window, noteId);
  window.setOpacity(Math.max(0.25, Math.min(1, note.opacity)));
  window.once('ready-to-show', () => {
    window.setTitle(note.title || 'Aether note');
    if (!hiding) window.show();
  });
  let timeout: NodeJS.Timeout | undefined;
  const saveBounds = () => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      if (window.isDestroyed() || collapsed.has(noteId)) return;
      const b = window.getBounds();
      const display = screen.getDisplayMatching(b);
      const snapped = magneticSnap(b, b, display.workArea);
      if (snapped.x !== b.x || snapped.y !== b.y)
        window.setPosition(Math.round(snapped.x), Math.round(snapped.y));
      try {
        repo.update(noteId, { ...b, ...snapped, monitor: String(display.id) });
        broadcast();
      } catch (error) {
        log('Bounds save failed: ' + String(error));
      }
    }, 150);
  };
  window.on('moved', saveBounds);
  window.on('resized', saveBounds);
  window.on('close', (event) => {
    if (!quitting && !closedSafely.has(window.id)) {
      event.preventDefault();
      void drainWindow(window)
        .then(() => {
          closedSafely.add(window.id);
          window.close();
        })
        .catch((e) => dialog.showErrorBox('Could not save before closing', String(e)));
      return;
    }
    if (timeout) clearTimeout(timeout);
    if (!quitting && !window.isDestroyed()) {
      const b = window.getBounds();
      try {
        repo.update(noteId, { ...b });
      } catch {}
    }
  });
  window.on('closed', () => {
    notes.delete(noteId);
    if (!quitting) saveLayout();
  });
}
function updateWindow(note: Note, patch: Partial<Note>) {
  const window = notes.get(note.id);
  if (!window || window.isDestroyed()) return;
  if (note.status !== 'active') {
    window.close();
    return;
  }
  window.setAlwaysOnTop(note.pinned);
  window.setMovable(!note.locked);
  window.setResizable(!note.locked);
  window.setOpacity(Math.max(0.25, Math.min(1, note.opacity)));
  window.setTitle(note.title || 'Aether note');
  if (['x', 'y', 'width', 'height'].some((k) => k in patch)) {
    const next = recoverBounds(
      note,
      screen.getAllDisplays().map((d) => d.workArea),
    );
    const now = window.getBounds();
    if (JSON.stringify(now) !== JSON.stringify(next)) window.setBounds(next);
  }
}
function hideAll() {
  hiding = !hiding;
  for (const w of notes.values()) hiding ? w.hide() : w.show();
}
function registerShortcuts(settings: Settings) {
  globalShortcut.unregisterAll();
  const errors: string[] = [];
  const actions: Record<string, () => void> = {
    new: () => {
      const n = repo.create('classic');
      openNote(n.id);
      broadcast();
    },
    clipboard: () => {
      void readClip()
        .then((c) => {
          const n = repo.create('clipboard', { text: c.text, html: c.html || escapeHtml(c.text) });
          openNote(n.id);
          broadcast();
        })
        .catch((e) => log(String(e)));
    },
    hide: hideAll,
    vault: () => showMain('vault'),
    trash: () => showMain('trash'),
    pin: () => {
      const focused = BrowserWindow.getFocusedWindow();
      for (const [noteId, w] of notes)
        if (w === focused) {
          const n = repo.snapshot().notes.find((n) => n.id === noteId)!;
          updateWindow(repo.update(noteId, { pinned: !n.pinned }), { pinned: !n.pinned });
          broadcast();
        }
    },
    clips: () => showMain('clipboard'),
    search: () => showMain('search'),
    ink: () => {
      const w = BrowserWindow.getFocusedWindow();
      w?.webContents.send('aether:command', 'ink');
    },
    palette: () => showMain('palette'),
  };
  for (const [name, shortcut] of Object.entries(settings.shortcuts)) {
    if (!actions[name] || !shortcut) continue;
    try {
      if (!globalShortcut.register(shortcut, actions[name])) errors.push(shortcut);
    } catch {
      errors.push(shortcut);
    }
  }
  if (errors.length) {
    log('Unavailable shortcuts: ' + errors.join(', '));
    if (!process.env.AETHER_TEST)
      void dialog.showMessageBox({
        type: 'warning',
        title: 'Some shortcuts are unavailable',
        message: errors.join('\n'),
        detail:
          'Choose alternatives in Aether Desk settings. Other applications may already use these keys.',
      });
  }
}
const escapeHtml = (text: string) =>
  '<p>' +
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>') +
  '</p>';
function handle(method: string, callback: (...args: any[]) => any) {
  ipcMain.handle('aether:' + method, (event, ...args) => {
    if (!windowIds.has(event.sender.id) || event.senderFrame !== event.sender.mainFrame)
      throw new Error('Untrusted renderer');
    return callback(...args);
  });
}
function setupIPC() {
  handle('snapshot', () => repo.snapshot());
  handle('create', (type, seed) => {
    const n = repo.create(type, seed ? obj(seed) : undefined);
    broadcast();
    return n;
  });
  handle('update', (noteId, patch) => {
    const p = obj(patch) as Partial<Note>;
    const n = repo.update(id(noteId), p);
    updateWindow(n, p);
    broadcast();
    return n;
  });
  for (const method of ['duplicate', 'restore', 'vault'] as const)
    handle(method, async (noteId) => {
      const editing = notes.get(id(noteId));
      if (editing) await drainWindow(editing);
      const n = repo[method](id(noteId));
      updateWindow(n, {});
      broadcast();
      return n;
    });
  handle('trash', async (noteId) => {
    const editing = notes.get(id(noteId));
    if (editing) await drainWindow(editing);
    const n = repo.trash(id(noteId));
    broadcast();
    const w = notes.get(noteId);
    if (w) {
      main?.webContents.send('aether:command', 'deleted:' + n.id);
      if (
        !process.env.AETHER_TEST &&
        (!main || !main.isVisible() || main.isMinimized()) &&
        Notification.isSupported()
      ) {
        const undo = new Notification({
          title: 'Aether Desk · The Drop Zone',
          body: 'Note dropped. Click to undo, or restore it in Aether Space within 24 hours.',
          icon,
        });
        undo.on('click', () => {
          const current = repo.snapshot().notes.find((note) => note.id === n.id);
          if (current?.status === 'trash') {
            const restored = repo.restore(n.id);
            broadcast();
            openNote(restored.id);
          } else showMain(current?.status === 'vault' ? 'vault' : 'trash');
        });
        undo.show();
      }
      w.webContents.send('aether:command', 'gravity');
      w.setIgnoreMouseEvents(true);
      w.setFocusable(false);
      w.blur();
      const s = repo.settings();
      if (s.motion === 'off') {
        closedSafely.add(w.id);
        w.close();
      } else {
        const initial = w.getBounds(),
          bottom = screen.getDisplayMatching(initial).bounds;
        const start = Date.now();
        const timer = setInterval(() => {
          if (w.isDestroyed()) {
            clearInterval(timer);
            return;
          }
          const t = (Date.now() - start) / 1000;
          w.setPosition(
            initial.x + Math.round(Math.sin(t * 4) * 15),
            initial.y + Math.round(1100 * t * t),
          );
          if (initial.y + 1100 * t * t > bottom.y + bottom.height || t > 1.2) {
            clearInterval(timer);
            closedSafely.add(w.id);
            w.close();
          }
        }, 16);
      }
    }
    return n;
  });
  handle('remove', async (noteId) => {
    id(noteId);
    const result = await dialog.showMessageBox({
      type: 'warning',
      title: 'Permanently delete this note?',
      message: 'This permanently removes the note and its history. This cannot be undone.',
      buttons: ['Cancel', 'Permanently delete'],
      defaultId: 0,
      cancelId: 0,
    });
    if (result.response !== 1) return false;
    const done = repo.remove(noteId);
    broadcast();
    return done;
  });
  handle('openNote', (noteId) => openNote(id(noteId)));
  handle('closeNote', (noteId) => notes.get(id(noteId))?.close());
  handle('windowAction', async (action, noteId) => {
    if (action === 'collapse') {
      const key = id(noteId),
        w = notes.get(key);
      if (!w) return;
      const old = collapsed.get(key);
      if (old) {
        collapsed.delete(key);
        w.setMinimumSize(280, 180);
        w.setSize(old.width, old.height);
      } else {
        const b = w.getBounds();
        collapsed.set(key, { width: b.width, height: b.height });
        w.setMinimumSize(280, 44);
        w.setSize(b.width, 44);
      }
    } else if (action === 'next-monitor') {
      const w = notes.get(id(noteId));
      if (!w) return;
      const displays = screen.getAllDisplays(),
        current = screen.getDisplayMatching(w.getBounds()),
        target = displays[(displays.findIndex((d) => d.id === current.id) + 1) % displays.length];
      w.setBounds(
        recoverBounds({ ...w.getBounds(), x: target.workArea.x + 40, y: target.workArea.y + 40 }, [
          target.workArea,
        ]),
      );
    } else if (action === 'lock') {
      repo.lock(id(noteId));
      broadcast();
    } else if (action === 'hide-all') hideAll();
    else if (action === 'show-main') showMain();
    else if (action === 'quit') {
      void requestQuit();
    } else if (action === 'minimize') {
      (noteId ? notes.get(id(noteId)) : main)?.minimize();
    } else if (action === 'focus') {
      openNote(id(noteId));
      for (const [key, w] of notes) key === noteId ? w.show() : w.hide();
    } else if (action === 'restore-all') {
      hiding = false;
      for (const w of notes.values()) w.show();
    } else if (action === 'pair-extension') {
      const result = await dialog.showMessageBox({
        type: 'question',
        title: 'Pair Chrome with Aether Desk',
        message: 'Allow your Chrome extension to create and open notes?',
        detail:
          'A new private pairing key will be copied to your clipboard. Paste it in the Aether Desk extension. Re-pairing revokes the old key. Keep this key private.',
        buttons: ['Cancel', 'Create pairing key'],
        defaultId: 0,
        cancelId: 0,
      });
      if (result.response === 1) {
        const token = randomBytes(32).toString('hex');
        fs.writeFileSync(
          path.join(root, 'settings/browser-pairing.json'),
          JSON.stringify({ token }),
        );
        await clipboard.writeText(token);
      }
    } else throw new Error('Unknown window action');
  });
  handle('copy', async (text, html) => {
    if (typeof text !== 'string' || text.length > 4_000_000 || (html && typeof html !== 'string'))
      throw new Error('Clipboard content is too large');
    await clipboard.write([
      new ClipboardItem({ 'text/plain': text, ...(html ? { 'text/html': html } : {}) }),
    ]);
    const settings = repo.settings();
    if (settings.clipboardMonitoring && !settings.privacyMode) repo.captureClip(text, html || '');
    broadcast();
    return true;
  });
  handle('readClipboard', readClip);
  handle('clips', async (action, clipId) => {
    if (typeof action !== 'string') throw new Error('Invalid clipboard command');
    if (action === 'capture') {
      const s = repo.settings();
      if (s.privacyMode) throw Error('Disable privacy mode to retain a clipping.');
      const c = await readClip();
      repo.captureClip(c.text, c.html);
      broadcast();
      return repo.clips('list');
    }
    const result = repo.clips(action, clipId);
    broadcast();
    return result;
  });
  handle('settings', (patch) => {
    const p = obj(patch);
    const settings = repo.settings(p);
    if ('launchAtLogin' in p && !process.env.AETHER_TEST)
      app.setLoginItemSettings({
        openAtLogin: settings.launchAtLogin,
        path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      });
    if ('shortcuts' in p) registerShortcuts(settings);
    broadcast();
    return settings;
  });
  handle('backup', async () => {
    await Promise.all(BrowserWindow.getAllWindows().map(drainWindow));
    return repo.backup();
  });
  handle('restoreBackup', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Restore an Aether Desk backup',
      defaultPath: path.join(root, 'backups'),
      properties: ['openFile'],
      filters: [{ name: 'Aether Desk backup', extensions: ['adbackup', 'json'] }],
    });
    if (result.canceled) return false;
    const confirm = await dialog.showMessageBox({
      type: 'warning',
      message: 'Replace your note library with this backup?',
      detail: 'A safety backup is created first. Already expired deleted notes will be removed.',
      buttons: ['Cancel', 'Restore backup'],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return false;
    await Promise.all(BrowserWindow.getAllWindows().map(drainWindow));
    const source = path.join(root, 'cache/restore-source.adbackup');
    fs.copyFileSync(result.filePaths[0], source);
    try {
      for (const w of notes.values()) {
        closedSafely.add(w.id);
        w.close();
      }
      repo.backup();
      repo.restoreBackup(source);
    } finally {
      fs.unlinkSync(source);
    }
    broadcast();
    return true;
  });
  handle('exportNotes', async (format, ids) => {
    await Promise.all(BrowserWindow.getAllWindows().map(drainWindow));
    if (!['json', 'txt', 'md', 'pdf', 'png', 'zip'].includes(format))
      throw new Error('Supported export formats: JSON, TXT, Markdown and PDF.');
    if (ids && (!Array.isArray(ids) || ids.length > 10000))
      throw new Error('Invalid note selection');
    const readable = repo.snapshot().notes.filter((n) => !ids || ids.includes(n.id));
    if (!['json', 'zip'].includes(format) && readable.some((n) => n.isLocked))
      throw Error(
        'Unlock protected notes before readable export. JSON and ZIP preserve encrypted data.',
      );
    const result = await dialog.showSaveDialog({
      title: 'Export notes',
      defaultPath: path.join(root, 'notes', 'AetherDesk-export.' + format),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (result.canceled || !result.filePath) return null;
    const data = repo.exportData(ids);
    if (format === 'json') fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2));
    else if (format === 'zip')
      fs.writeFileSync(
        result.filePath,
        zipFiles([
          { name: 'AetherDesk.json', data: Buffer.from(JSON.stringify(data)) },
          ...data.attachments.map((a: any) => ({
            name: 'attachments/' + a.storage_name,
            data: Buffer.from(a.data, 'base64'),
          })),
        ]),
      );
    else if (format === 'png') {
      const n = readable[0];
      if (!n) throw Error('Create a note before exporting PNG.');
      const ink = n.ink
        .map((s) => {
          const points = getStroke(
            s.points.map((p) => [p.x, p.y, p.pressure]),
            { size: s.width, simulatePressure: false },
          );
          return (
            '<polygon points="' +
            points.map((p) => p.join(',')).join(' ') +
            '" fill="' +
            (/^#[a-f0-9]{3,8}$/i.test(s.color) ? s.color : '#263d35') +
            '" opacity="' +
            s.opacity +
            '"/>'
          );
        })
        .join('');
      const escaped = (
        n.title +
        '\n\n' +
        n.text +
        '\n' +
        n.tasks.map((t) => (t.done ? '[x] ' : '[ ] ') + t.text).join('\n')
      )
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;');
      const win = new BrowserWindow({
        show: false,
        width: 1400,
        height: 1800,
        webPreferences: {
          offscreen: true,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });
      await win.loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(
            '<meta charset="utf-8"><body style="margin:0;background:' +
              n.color +
              '"><pre style="font:25px/1.8 Segoe UI;padding:60px;white-space:pre-wrap">' +
              escaped +
              '</pre><svg width="1400" height="1800" style="position:absolute;inset:0"><g transform="scale(2)">' +
              ink +
              '</g></svg></body>',
          ),
      );
      fs.writeFileSync(result.filePath, (await win.webContents.capturePage()).toPNG());
      win.destroy();
    } else {
      const list = repo.snapshot().notes.filter((n) => (!ids || ids.includes(n.id)) && !n.isLocked);
      const content = (list as Note[])
        .map(
          (n) =>
            `# ${n.title}\n\n${n.text}\n${n.tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n')}`,
        )
        .join('\n\n---\n\n');
      if (format === 'pdf') {
        const print = new BrowserWindow({
          show: false,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        });
        await print.loadURL(
          'data:text/html;charset=utf-8,' +
            encodeURIComponent(
              '<meta charset="utf-8"><style>body{font:14px Segoe UI;white-space:pre-wrap;padding:36px}</style><body>' +
                content.replace(/&/g, '&amp;').replace(/</g, '&lt;') +
                '</body>',
            ),
        );
        fs.writeFileSync(
          result.filePath,
          await print.webContents.printToPDF({ printBackground: true }),
        );
        print.destroy();
      } else fs.writeFileSync(result.filePath, content);
    }
    return result.filePath;
  });
  handle('importNotes', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import Aether Desk JSON',
      properties: ['openFile'],
      filters: [{ name: 'Aether Desk JSON', extensions: ['json'] }],
    });
    if (result.canceled) return 0;
    const file = result.filePaths[0];
    if (fs.statSync(file).size > 30_000_000) throw new Error('Import exceeds 30 MB');
    const count = repo.importData(JSON.parse(fs.readFileSync(file, 'utf8')));
    broadcast();
    return count;
  });
  handle('attach', async (noteId) => {
    id(noteId);
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      title: 'Attach files (up to 25 MB each)',
    });
    if (!result.canceled) for (const file of result.filePaths) repo.addAttachment(noteId, file);
    broadcast();
    return repo.snapshot().notes.find((n) => n.id === noteId);
  });
  handle('openAttachment', async (noteId, attachmentId) => {
    const content = repo.readAttachment(id(noteId), id(attachmentId));
    if (!/\.(png|jpe?g|gif|webp|pdf|txt|md|csv|json)$/i.test(content.name))
      throw Error(
        'Only common images, PDF and text files can be opened directly. Export other attachments with a JSON backup.',
      );
    const note = repo.snapshot().notes.find((n) => n.id === noteId)!;
    let file: string;
    if (note.encrypted) {
      const result = await dialog.showSaveDialog({
        title: 'Export decrypted attachment',
        defaultPath: path.join(root, 'attachments', path.basename(content.name)),
        message:
          'Opening this file requires a plain text copy outside the encrypted note. Choose where to save it.',
      });
      if (result.canceled || !result.filePath) return;
      file = result.filePath;
    } else {
      file = path.join(root, 'cache', attachmentId + '-' + path.basename(content.name));
    }
    fs.writeFileSync(file, content.data);
    const error = await shell.openPath(file);
    if (error) throw Error(error);
  });
  handle('history', (noteId) => repo.history(id(noteId)));
  handle('restoreRevision', (noteId, revisionId) => {
    const note = repo.restoreRevision(id(noteId), id(revisionId));
    broadcast();
    return note;
  });
  handle('protect', (noteId, password) => {
    if (typeof password !== 'string') throw new Error('Invalid password');
    const n = repo.protect(id(noteId), password);
    broadcast();
    return n;
  });
  handle('unlock', (noteId, password) => {
    if (typeof password !== 'string') throw new Error('Invalid password');
    const n = repo.unlock(id(noteId), password);
    broadcast();
    return n;
  });
}
const seenNonces = new Set<string>();
async function protocolCapture(raw: string) {
  try {
    if (raw.length > 100_000) throw new Error('Capture exceeds maximum size');
    const url = new URL(raw);
    if (url.protocol !== 'aetherdesk:') return;
    const pairing = JSON.parse(
      fs.readFileSync(path.join(root, 'settings/browser-pairing.json'), 'utf8'),
    );
    const token = url.searchParams.get('token') || '';
    if (
      token.length !== pairing.token.length ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(pairing.token))
    )
      throw new Error('Chrome pairing key is invalid. Pair the extension in Settings.');
    const payload = JSON.parse(
      Buffer.from(url.searchParams.get('data') || '', 'base64url').toString('utf8'),
    );
    obj(payload);
    if (
      typeof payload.nonce !== 'string' ||
      !/^[-a-zA-Z0-9]{16,80}$/.test(payload.nonce) ||
      !Number.isSafeInteger(payload.timestamp) ||
      seenNonces.has(payload.nonce) ||
      Math.abs(Date.now() - payload.timestamp) > 300000
    )
      throw new Error('Capture request expired or was already used');
    if (seenNonces.size > 1000) seenNonces.clear();
    seenNonces.add(payload.nonce);
    if (url.hostname === 'open') {
      openNote(id(payload.id));
      return;
    }
    if (
      url.hostname !== 'capture' ||
      typeof payload.text !== 'string' ||
      payload.text.length > 50000
    )
      throw new Error('Invalid capture');
    const source =
      typeof payload.url === 'string' && /^https?:\/\//.test(payload.url)
        ? payload.url.slice(0, 2000)
        : '';
    const n = repo.create('bookmark', {
      title: String(payload.title || 'From Chrome').slice(0, 200),
      text: payload.text + (source ? '\n\n' + source : ''),
      html: escapeHtml(payload.text + (source ? '\n\n' + source : '')),
      tags: ['Chrome'],
      folder: 'Web captures',
    });
    openNote(n.id);
    broadcast();
  } catch (error) {
    void dialog.showMessageBox({
      type: 'error',
      title: 'Chrome capture',
      message: error instanceof Error ? error.message : 'Capture could not be read',
    });
  }
}
function cleanup() {
  repo.cleanup();
  broadcast();
}
const gotLock = process.env.AETHER_TEST ? true : app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', (_, argv) => {
    const capture = argv.find((v) => v.startsWith('aetherdesk:'));
    if (capture) void protocolCapture(capture);
    else showMain();
  });
  app
    .whenReady()
    .then(() => {
      repo = new Repository(root);
      session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) =>
        callback(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        const url = details.url;
        callback({ cancel: /^https?:/.test(url) && !process.env.AETHER_DEV_URL });
      });
      Menu.setApplicationMenu(null);
      setupIPC();
      if (!process.env.AETHER_TEST) {
        if (app.isPackaged)
          app.setAsDefaultProtocolClient(
            'aetherdesk',
            process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
          );
        tray = new Tray(
          nativeImage.createFromPath(path.join(app.getAppPath(), 'assets/icons/tray.png')),
        );
        tray.setToolTip('Aether Desk — a little space to think');
        tray.setContextMenu(
          Menu.buildFromTemplate([
            { label: 'Open Aether Space', click: () => showMain() },
            {
              label: 'New sticky note',
              click: () => {
                const n = repo.create('classic');
                openNote(n.id);
                broadcast();
              },
            },
            { label: 'Show / hide notes', click: hideAll },
            { type: 'separator' },
            { label: 'Aether Vault', click: () => showMain('vault') },
            { label: 'The Drop Zone', click: () => showMain('trash') },
            { type: 'separator' },
            {
              label: 'Quit Aether Desk',
              click: () => {
                void requestQuit();
              },
            },
          ]),
        );
        tray.on('double-click', () => showMain());
        registerShortcuts(repo.snapshot().settings);
      }
      cleanup();
      showMain();
      if (!process.env.AETHER_TEST) {
        let ids: string[] = [];
        try {
          ids = JSON.parse(fs.readFileSync(layoutFile, 'utf8'));
        } catch {}
        for (const note of repo.snapshot().notes)
          if (note.status === 'active' && (note.pinned || ids.includes(note.id))) openNote(note.id);
      }
      const capture = process.argv.find((v) => v.startsWith('aetherdesk:'));
      if (capture) void protocolCapture(capture);
      powerMonitor.on('resume', cleanup);
      screen.on('display-removed', () => {
        for (const [noteId, w] of notes) {
          const n = repo.snapshot().notes.find((n) => n.id === noteId);
          if (n)
            w.setBounds(
              recoverBounds(
                n,
                screen.getAllDisplays().map((d) => d.workArea),
              ),
            );
        }
      });
      timers.push(setInterval(cleanup, 60_000));
      let previous = '';
      let reading = false;
      timers.push(
        setInterval(async () => {
          if (reading) return;
          reading = true;
          try {
            const s = repo.snapshot().settings;
            if (!s.clipboardMonitoring || s.privacyMode) return;
            const clip = await readClip();
            const text = clip.text;
            if (text === previous || !text || text.length > 100000) return;
            previous = text;
            if (
              /(?:password|passwd|one.time|otp|secret|api[_-]?key|token)\s*[:=]|^\d{4,8}$|-----BEGIN.*PRIVATE KEY|^eyJ[A-Za-z0-9_-]+\./i.test(
                text,
              )
            )
              return;
            repo.captureClip(text, clip.html);
            broadcast();
          } catch (error) {
            log('Clipboard monitor: ' + String(error));
          } finally {
            reading = false;
          }
        }, 1500),
      );
      let backupDay = '';
      timers.push(
        setInterval(() => {
          if (!repo.snapshot().settings.autoBackup) return;
          const today = new Date().toISOString().slice(0, 10);
          if (today !== backupDay) {
            try {
              repo.backup();
              backupDay = today;
            } catch (error) {
              log('Automatic backup failed: ' + String(error));
            }
          }
        }, 15 * 60_000),
      );
      let lastReminders = new Set<string>();
      timers.push(
        setInterval(() => {
          const due = new Set<string>();
          for (const n of repo.snapshot().notes) {
            if (n.status !== 'active') continue;
            for (const t of n.tasks)
              if (!t.done && !t.cancelled && t.due && new Date(t.due).getTime() <= Date.now()) {
                due.add(t.id);
                if (!lastReminders.has(t.id) && Notification.isSupported())
                  new Notification({
                    title: n.title || 'Aether reminder',
                    body: t.text,
                    icon,
                  }).show();
              }
          }
          lastReminders = due;
        }, 30_000),
      );
      log('Main ready. Electron ' + process.versions.electron + '; storage ' + root);
    })
    .catch((error) => {
      log('Startup failed: ' + String(error));
      void dialog.showErrorBox('Aether Desk could not start', String(error));
      app.quit();
    });
}
app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
app.on('before-quit', (event) => {
  if (!quitting) {
    event.preventDefault();
    void requestQuit();
    return;
  }
  for (const timer of timers) clearInterval(timer);
  globalShortcut.unregisterAll();
  tray?.destroy();
});
app.on('will-quit', () => {
  try {
    repo?.close();
  } catch (error) {
    log('Database close: ' + String(error));
  }
});
process.on('uncaughtException', (error) => {
  log('Uncaught error: ' + error.stack);
  if (app.isReady()) dialog.showErrorBox('Aether Desk encountered an error', error.message);
});
process.on('unhandledRejection', (error) => log('Unhandled rejection: ' + String(error)));
