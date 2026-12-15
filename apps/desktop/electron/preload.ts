import { contextBridge, ipcRenderer } from 'electron';
import type { AetherAPI } from '../../../packages/shared/types';
const call = (method: string, ...args: unknown[]) =>
  ipcRenderer.invoke('aether:' + method, ...args);
const api: AetherAPI = {
  snapshot: () => call('snapshot'),
  create: (type, seed) => call('create', type, seed),
  update: (id, patch) => call('update', id, patch),
  duplicate: (id) => call('duplicate', id),
  trash: (id) => call('trash', id),
  restore: (id) => call('restore', id),
  vault: (id) => call('vault', id),
  remove: (id) => call('remove', id),
  openNote: (id) => call('openNote', id),
  closeNote: (id) => call('closeNote', id),
  windowAction: (action, id) => call('windowAction', action, id),
  copy: (text, html) => call('copy', text, html),
  readClipboard: () => call('readClipboard'),
  clips: (action, id) => call('clips', action, id),
  settings: (patch) => call('settings', patch),
  backup: () => call('backup'),
  restoreBackup: () => call('restoreBackup'),
  exportNotes: (format, ids) => call('exportNotes', format, ids),
  importNotes: () => call('importNotes'),
  attach: (id) => call('attach', id),
  openAttachment: (id, attachmentId) => call('openAttachment', id, attachmentId),
  history: (id) => call('history', id),
  restoreRevision: (id, revisionId) => call('restoreRevision', id, revisionId),
  protect: (id, password) => call('protect', id, password),
  unlock: (id, password) => call('unlock', id, password),
  onChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('aether:changed', listener);
    return () => ipcRenderer.removeListener('aether:changed', listener);
  },
  onCommand: (callback) => {
    const listener = (_: unknown, command: string) => callback(command);
    ipcRenderer.on('aether:command', listener);
    return () => ipcRenderer.removeListener('aether:command', listener);
  },
};
contextBridge.exposeInMainWorld('aether', Object.freeze(api));
