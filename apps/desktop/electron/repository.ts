import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  decrypt,
  decryptJson,
  deriveKey,
  encrypt,
  encryptJson,
  newSalt,
  validateEnvelope,
  validateSalt,
} from './crypto';
import {
  NOTE_TYPES,
  type Note,
  type Snapshot,
  type Settings,
} from '../../../packages/shared/types';
type Row = Record<string, any>;
const DAY = 86_400_000,
  CONTENT = 8 * 1024 * 1024,
  FILE = 25 * 1024 * 1024,
  BACKUP = 512 * 1024 * 1024;
const DEFAULTS: Settings = {
  theme: 'light',
  motion: 'balanced',
  clipboardMonitoring: false,
  privacyMode: false,
  minimizeToTray: true,
  launchAtLogin: false,
  tripleClickMs: 650,
  deleteEffect: 'gravity',
  backupRetention: 7,
  autoBackup: true,
  vaultBehavior: 'move',
  fontSize: 15,
  shortcuts: {
    new: 'Control+Alt+N',
    clipboard: 'Control+Alt+V',
    hide: 'Control+Alt+A',
    vault: 'Control+Alt+S',
    trash: 'Control+Alt+B',
    pin: 'Control+Alt+P',
    clips: 'Control+Alt+C',
    search: 'Control+Alt+F',
    ink: 'Control+Alt+I',
    palette: 'Control+Alt+Space',
  },
};
const META = new Set([
  'id',
  'type',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'expiresAt',
  'revision',
  'encrypted',
  'isLocked',
  'attachments',
  'status',
  '__proto__',
  'constructor',
  'prototype',
]);
const VISUAL = [
  'x',
  'y',
  'width',
  'height',
  'monitor',
  'rotation',
  'color',
  'material',
  'opacity',
  'pinned',
  'locked',
  'favorite',
];
function obj(v: unknown): asserts v is Row {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(v))
  )
    throw Error('Expected an object');
}
function id(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v))
    throw Error('Invalid identifier');
  return v;
}
function time(v: unknown): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw Error('Invalid timestamp');
  return v;
}
function noteType(v: unknown): string {
  if (typeof v !== 'string' || !NOTE_TYPES.some((t) => t.id === v))
    throw Error('Unknown note template');
  return v;
}
function json<T>(value: T, limit = CONTENT): T {
  const walk = (x: any, depth = 0): void => {
    if (depth > 30) throw Error('Data too deeply nested');
    if (typeof x === 'number' && !Number.isFinite(x)) throw Error('Numbers must be finite');
    if (['function', 'symbol', 'bigint'].includes(typeof x)) throw Error('Invalid JSON value');
    if (x && typeof x === 'object')
      for (const [k, v] of Object.entries(x)) {
        if (['__proto__', 'constructor', 'prototype'].includes(k)) throw Error('Invalid property');
        walk(v, depth + 1);
      }
  };
  walk(value);
  const s = JSON.stringify(value);
  if (!s || Buffer.byteLength(s) > limit) throw Error('Data exceeds size limit');
  return JSON.parse(s);
}
function fields(input: Row): Row {
  obj(input);
  const p: Row = {};
  for (const [k, v] of Object.entries(input)) if (!META.has(k)) p[k] = v;
  const clean = json(p);
  for (const dimension of ['width', 'height'])
    if (clean[dimension] !== undefined && (clean[dimension] < 100 || clean[dimension] > 10000))
      throw Error('Invalid dimension');
  for (const k of ['title', 'html', 'text', 'folder', 'material', 'monitor'])
    if (clean[k] !== undefined && typeof clean[k] !== 'string') throw Error(k + ' must be text');
  if ((clean.title?.length ?? 0) > 500 || (clean.folder?.length ?? 0) > 200)
    throw Error('Text field too long');
  for (const k of ['x', 'y', 'width', 'height', 'rotation', 'opacity'])
    if (clean[k] !== undefined && (typeof clean[k] !== 'number' || !Number.isFinite(clean[k])))
      throw Error('Invalid ' + k);
  for (const k of ['pinned', 'locked', 'favorite'])
    if (clean[k] !== undefined && typeof clean[k] !== 'boolean') throw Error('Invalid ' + k);
  if (clean.opacity !== undefined && (clean.opacity < 0.25 || clean.opacity > 1))
    throw Error('Opacity must be between 0.25 and 1');
  if (
    clean.color !== undefined &&
    (typeof clean.color !== 'string' ||
      !/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(clean.color))
  )
    throw Error('Invalid color');
  if (clean.tags !== undefined) {
    if (
      !Array.isArray(clean.tags) ||
      clean.tags.length > 50 ||
      clean.tags.some((t: any) => typeof t !== 'string' || t.length > 80)
    )
      throw Error('Invalid tags');
    clean.tags = [
      ...new Set(clean.tags.map((t: string) => t.normalize('NFKC').trim()).filter(Boolean)),
    ];
  }
  if (clean.tasks !== undefined) {
    if (!Array.isArray(clean.tasks) || clean.tasks.length > 10000) throw Error('Invalid tasks');
    for (const t of clean.tasks) {
      obj(t);
      id(t.id);
      if (
        typeof t.text !== 'string' ||
        typeof t.done !== 'boolean' ||
        (t.cancelled !== undefined && typeof t.cancelled !== 'boolean') ||
        (t.priority !== undefined && !['low', 'normal', 'high'].includes(t.priority)) ||
        (t.due !== undefined &&
          (typeof t.due !== 'string' ||
            t.due.length > 64 ||
            (t.due !== '' && !Number.isFinite(Date.parse(t.due)))))
      )
        throw Error('Invalid task');
    }
  }
  if (clean.ink !== undefined) {
    if (!Array.isArray(clean.ink) || clean.ink.length > 10000) throw Error('Invalid ink');
    for (const s of clean.ink) {
      obj(s);
      id(s.id);
      if (
        typeof s.tool !== 'string' ||
        typeof s.color !== 'string' ||
        !Array.isArray(s.points) ||
        s.points.length > 100000 ||
        typeof s.width !== 'number' ||
        s.width < 0.1 ||
        s.width > 100 ||
        typeof s.opacity !== 'number' ||
        s.opacity < 0 ||
        s.opacity > 1
      )
        throw Error('Invalid stroke');
      for (const p of s.points)
        if (
          !p ||
          ![p.x, p.y, p.pressure].every((v) => typeof v === 'number' && Number.isFinite(v)) ||
          p.pressure < 0 ||
          p.pressure > 1 ||
          ['tiltX', 'tiltY'].some(
            (key) =>
              p[key] !== undefined &&
              (typeof p[key] !== 'number' || !Number.isFinite(p[key]) || Math.abs(p[key]) > 90),
          )
        )
          throw Error('Invalid ink point');
    }
  }
  return clean;
}
function seed(p: Row = {}): Row {
  obj(p);
  const value = fields({
    title: 'Untitled note',
    html: '',
    text: '',
    tasks: [],
    ink: [],
    x: 80,
    y: 80,
    width: 360,
    height: 440,
    monitor: '',
    rotation: 0,
    color: '#f5e7a3',
    material: 'paper',
    opacity: 1,
    pinned: false,
    locked: false,
    favorite: false,
    folder: '',
    tags: [],
    ...p,
  });
  if (!value.html && value.text) value.html = plainHTML(value.text);
  return value;
}
const plainHTML = (text: string) =>
  '<p>' +
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>') +
  '</p>';
const visual = (p: Row) =>
  JSON.stringify(
    Object.fromEntries(VISUAL.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])),
  );
const mime = (name: string) =>
  (
    ({
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.pdf': 'application/pdf',
      '.txt': 'text/plain',
      '.md': 'text/markdown',
    }) as Row
  )[path.extname(name).toLowerCase()] || 'application/octet-stream';
function validateSettings(p: unknown): Row {
  obj(p);
  const result = json(p, 65536);
  for (const [k, v] of Object.entries(result)) {
    if (!(k in DEFAULTS)) throw Error('Unknown setting: ' + k);
    if (k === 'shortcuts') {
      obj(v);
      for (const [key, shortcut] of Object.entries(v))
        if (!(key in DEFAULTS.shortcuts) || typeof shortcut !== 'string' || shortcut.length > 150)
          throw Error('Invalid shortcut');
    } else if (typeof v !== typeof (DEFAULTS as any)[k]) throw Error('Invalid setting: ' + k);
  }
  if (
    result.theme !== undefined &&
    ![
      'light',
      'dark',
      'system',
      'amoled',
      'fluent',
      'minimal',
      'retro',
      'cyberpunk',
      'nature',
      'developer',
    ].includes(result.theme)
  )
    throw Error('Invalid theme');
  if (
    result.motion !== undefined &&
    !['off', 'minimal', 'balanced', 'cinematic'].includes(result.motion)
  )
    throw Error('Invalid motion setting');
  if (
    result.deleteEffect !== undefined &&
    ![
      'gravity',
      'crumple',
      'shred',
      'origami',
      'airplane',
      'dissolve',
      'pixel',
      'wind',
      'burn',
    ].includes(result.deleteEffect)
  )
    throw Error('Invalid deletion effect');
  if (result.vaultBehavior !== undefined && !['move', 'copy'].includes(result.vaultBehavior))
    throw Error('Invalid vault behavior');
  for (const [k, min, max] of [
    ['backupRetention', 1, 100],
    ['tripleClickMs', 200, 3000],
    ['fontSize', 10, 32],
  ] as const)
    if (
      result[k] !== undefined &&
      (!Number.isInteger(result[k]) || result[k] < min || result[k] > max)
    )
      throw Error('Invalid ' + k);
  return result;
}
export class Repository {
  readonly root: string;
  readonly databasePath: string;
  private attachmentRoot: string;
  private backupRoot: string;
  private db: DatabaseSync;
  private keys = new Map<string, Buffer>();
  private closed = false;
  constructor(
    root: string,
    private clock: () => number = Date.now,
  ) {
    if (!path.isAbsolute(root)) throw Error('Storage path must be absolute');
    this.root = path.resolve(root);
    this.attachmentRoot = path.join(root, 'attachments');
    this.backupRoot = path.join(root, 'backups');
    for (const dir of ['database', 'attachments', 'backups'])
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    this.databasePath = path.join(root, 'database/aether.sqlite');
    this.db = new DatabaseSync(this.databasePath);
    try {
      this.db.exec(
        'PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;',
      );
      this.migrate();
      this.cleanup();
      const managed = new Set(
        this.all('SELECT storage_name FROM attachments').map((a) => a.storage_name),
      );
      for (const filename of fs.readdirSync(this.attachmentRoot)) {
        if (/^[a-f0-9-]{36}\.bin$/.test(filename) && !managed.has(filename))
          this.unlink([filename]);
      }
    } catch (e) {
      this.db.close();
      throw e;
    }
  }
  private now() {
    return time(Math.floor(this.clock()));
  }
  private all(sql: string, ...p: any[]): Row[] {
    if (this.closed) throw Error('Repository closed');
    return this.db.prepare(sql).all(...p) as Row[];
  }
  private one(sql: string, ...p: any[]) {
    return this.all(sql, ...p)[0];
  }
  private run(sql: string, ...p: any[]) {
    if (this.closed) throw Error('Repository closed');
    this.db.prepare(sql).run(...p);
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private migrate() {
    const version = Number(this.one('PRAGMA user_version')?.user_version ?? 0);
    if (version > 1) throw Error('Database requires a newer Aether Desk');
    if (version === 1) return;
    this.tx(() => {
      this.db.exec(`
 CREATE TABLE notes(id TEXT PRIMARY KEY,type TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','vault','trash')),trashed_at INTEGER,expires_at INTEGER,revision INTEGER NOT NULL,encrypted INTEGER NOT NULL DEFAULT 0,salt TEXT,payload TEXT NOT NULL,visual TEXT NOT NULL,CHECK((status='trash' AND expires_at=trashed_at+86400000) OR (status!='trash' AND expires_at IS NULL AND trashed_at IS NULL)));
 CREATE INDEX notes_expiry ON notes(status,expires_at);CREATE INDEX notes_updated ON notes(updated_at DESC);
 CREATE TABLE tags(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL COLLATE NOCASE);CREATE TABLE note_tags(note_id TEXT REFERENCES notes(id) ON DELETE CASCADE,tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,PRIMARY KEY(note_id,tag_id));
 CREATE TABLE attachments(id TEXT PRIMARY KEY,note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,storage_name TEXT UNIQUE NOT NULL,metadata TEXT NOT NULL,size INTEGER NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE revisions(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,created_at INTEGER NOT NULL,payload TEXT NOT NULL);CREATE INDEX revisions_note ON revisions(note_id,seq DESC);
 CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE clipboard_history(id TEXT PRIMARY KEY,text TEXT NOT NULL,html TEXT NOT NULL,created_at INTEGER NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,category TEXT NOT NULL DEFAULT 'text');
 CREATE VIRTUAL TABLE note_search USING fts5(note_id UNINDEXED,title,body,tags);PRAGMA user_version=1;`);
    });
  }
  private row(noteId: string): Row {
    const r = this.one('SELECT * FROM notes WHERE id=?', id(noteId));
    if (!r) throw Error('Note no longer exists');
    if (r.status === 'trash' && r.expires_at <= this.now()) {
      this.remove(noteId);
      throw Error('Note has expired');
    }
    return r;
  }
  private key(noteId: string) {
    const k = this.keys.get(noteId);
    if (!k) throw Error('Unlock this note first');
    return k;
  }
  private decode(r: Row): Row {
    return seed(r.encrypted ? decryptJson(r.payload, this.key(r.id)) : JSON.parse(r.payload));
  }
  private encode(p: Row, r: Row) {
    return r.encrypted ? encryptJson(p, this.key(r.id)) : JSON.stringify(p);
  }
  private file(name: string, exists = false) {
    if (!/^[a-f0-9-]{36}\.bin$/.test(name)) throw Error('Invalid attachment path');
    const filename = path.join(this.attachmentRoot, name);
    if (exists) {
      if (fs.lstatSync(filename).isSymbolicLink() || !fs.statSync(filename).isFile())
        throw Error('Invalid attachment');
      const relative = path.relative(
        fs.realpathSync(this.attachmentRoot),
        fs.realpathSync(filename),
      );
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
        throw Error('Unsafe attachment path');
    }
    return filename;
  }
  private unlink(names: string[]) {
    for (const n of names)
      try {
        fs.unlinkSync(this.file(n));
      } catch {
        /* Missing files are already removed. */
      }
  }
  private attachment(a: Row, r: Row): any {
    const meta = r.encrypted
      ? decryptJson(a.metadata, this.key(r.id), 'attachment-meta')
      : JSON.parse(a.metadata);
    return { id: a.id, ...meta, size: a.size };
  }
  private present(r: Row, supplied?: Row): Note {
    const isLocked = !!(r.encrypted && !this.keys.has(r.id));
    const p = isLocked
      ? { ...seed(), ...JSON.parse(r.visual), title: 'Locked note' }
      : supplied
        ? seed(supplied)
        : this.decode(r);
    return {
      ...p,
      ...(supplied ? {} : JSON.parse(r.visual)),
      id: r.id,
      type: r.type,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      status: r.status,
      deletedAt: r.trashed_at,
      expiresAt: r.status === 'trash' ? r.expires_at : null,
      revision: r.revision,
      encrypted: !!r.encrypted,
      isLocked,
      attachments: isLocked
        ? []
        : this.all('SELECT * FROM attachments WHERE note_id=? ORDER BY created_at,id', r.id).map(
            (a) => this.attachment(a, r),
          ),
    } as Note;
  }
  private index(noteId: string, p: Row | null) {
    this.run('DELETE FROM note_search WHERE note_id=?', noteId);
    this.run('DELETE FROM note_tags WHERE note_id=?', noteId);
    if (p) {
      this.run(
        'INSERT INTO note_search(note_id,title,body,tags)VALUES(?,?,?,?)',
        noteId,
        p.title || '',
        [p.text || '', ...(p.tasks || []).map((t: any) => t.text)].join('\n'),
        (p.tags || []).join(' '),
      );
      for (const tag of p.tags || []) {
        this.run('INSERT OR IGNORE INTO tags(name)VALUES(?)', tag);
        this.run(
          'INSERT OR IGNORE INTO note_tags(note_id,tag_id)SELECT ?,id FROM tags WHERE name=? COLLATE NOCASE',
          noteId,
          tag,
        );
      }
    }
    this.run('DELETE FROM tags WHERE id NOT IN(SELECT tag_id FROM note_tags)');
  }
  private revision(r: Row, p: Row) {
    const snapshot = { ...p, type: r.type, revision: r.revision };
    this.run(
      'INSERT INTO revisions(id,note_id,created_at,payload)VALUES(?,?,?,?)',
      randomUUID(),
      r.id,
      r.updated_at,
      this.encode(snapshot, r),
    );
    this.run(
      'DELETE FROM revisions WHERE note_id=? AND seq NOT IN(SELECT seq FROM revisions WHERE note_id=? ORDER BY seq DESC LIMIT 100)',
      r.id,
      r.id,
    );
  }
  private insert(t: string, p: Row, at: number) {
    const noteId = randomUUID();
    this.run(
      "INSERT INTO notes(id,type,created_at,updated_at,status,revision,encrypted,payload,visual)VALUES(?,?,?,?,'active',1,0,?,?)",
      noteId,
      t,
      at,
      at,
      JSON.stringify(p),
      visual(p),
    );
    this.index(noteId, p);
    this.revision(this.row(noteId), p);
    return noteId;
  }
  snapshot(): Snapshot {
    this.cleanup();
    return {
      notes: this.all('SELECT * FROM notes ORDER BY updated_at DESC,id').map((r) =>
        this.present(r),
      ),
      clips: this.clips('list'),
      settings: this.settings(),
      storagePath: this.root,
    };
  }
  create(t = 'classic', p: Row = {}): Note {
    const value = seed(p),
      template = noteType(t),
      at = this.now();
    return this.present(this.row(this.tx(() => this.insert(template, value, at))));
  }
  update(noteId: string, patch: Row): Note {
    const r = this.row(noteId);
    if ('status' in patch) throw Error('Use restore, vault or trash to change note location');
    const metadataOnly = Object.keys(patch).every((key) => VISUAL.includes(key));
    if (r.encrypted && !this.keys.has(noteId) && metadataOnly) {
      const metadata = fields({ ...JSON.parse(r.visual), ...fields(patch) });
      this.tx(() =>
        this.run(
          'UPDATE notes SET visual=?,updated_at=? WHERE id=?',
          visual(metadata),
          this.now(),
          noteId,
        ),
      );
      return this.present(this.row(noteId));
    }
    const p = fields({ ...this.decode(r), ...JSON.parse(r.visual), ...fields(patch) }),
      t = patch.type === undefined ? r.type : noteType(patch.type),
      at = this.now();
    if (
      t !== r.type &&
      ['code', 'markdown', 'calculation'].includes(r.type) &&
      !['code', 'markdown', 'calculation'].includes(t) &&
      patch.html === undefined
    )
      p.html = plainHTML(p.text);
    this.tx(() => {
      this.run(
        'UPDATE notes SET type=?,payload=?,visual=?,updated_at=?,revision=revision+? WHERE id=?',
        t,
        this.encode(p, r),
        visual(p),
        at,
        metadataOnly ? 0 : 1,
        noteId,
      );
      if (!metadataOnly) {
        this.index(noteId, r.encrypted ? null : p);
        this.revision(this.row(noteId), p);
      }
    });
    return this.present(this.row(noteId));
  }
  private copy(noteId: string, status: 'active' | 'vault'): Note {
    const r = this.row(noteId),
      p = this.decode(r),
      at = this.now(),
      newId = randomUUID(),
      files: string[] = [];
    p.x += 24;
    p.y += 24;
    const remap = (arr: any[]) => arr.map((v) => ({ ...v, id: randomUUID() }));
    p.tasks = remap(p.tasks);
    p.ink = remap(p.ink);
    if (r.encrypted) this.keys.set(newId, Buffer.from(this.key(noteId)));
    try {
      this.tx(() => {
        this.run(
          'INSERT INTO notes(id,type,created_at,updated_at,status,revision,encrypted,salt,payload,visual)VALUES(?,?,?,?,?,1,?,?,?,?)',
          newId,
          r.type,
          at,
          at,
          status,
          r.encrypted,
          r.salt,
          this.encode(p, { ...r, id: newId }),
          visual(p),
        );
        for (const a of this.all('SELECT * FROM attachments WHERE note_id=?', noteId)) {
          const name = randomUUID() + '.bin';
          files.push(name);
          fs.copyFileSync(
            this.file(a.storage_name, true),
            this.file(name),
            fs.constants.COPYFILE_EXCL,
          );
          this.run(
            'INSERT INTO attachments(id,note_id,storage_name,metadata,size,created_at)VALUES(?,?,?,?,?,?)',
            randomUUID(),
            newId,
            name,
            a.metadata,
            a.size,
            at,
          );
        }
        this.index(newId, r.encrypted ? null : p);
        this.revision(this.row(newId), p);
      });
    } catch (e) {
      this.unlink(files);
      this.keys.get(newId)?.fill(0);
      this.keys.delete(newId);
      throw e;
    }
    return this.present(this.row(newId));
  }
  duplicate(noteId: string) {
    return this.copy(noteId, 'active');
  }
  trash(noteId: string): Note {
    const r = this.row(noteId);
    if (r.status === 'trash') return this.present(r);
    const at = this.now();
    this.tx(() =>
      this.run(
        "UPDATE notes SET status='trash',trashed_at=?,expires_at=?,updated_at=? WHERE id=?",
        at,
        at + DAY,
        at,
        noteId,
      ),
    );
    return this.present(this.row(noteId));
  }
  restore(noteId: string): Note {
    const r = this.row(noteId);
    if (r.status === 'active') return this.present(r);
    this.tx(() =>
      this.run(
        "UPDATE notes SET status='active',trashed_at=NULL,expires_at=NULL,updated_at=? WHERE id=?",
        this.now(),
        noteId,
      ),
    );
    return this.present(this.row(noteId));
  }
  vault(noteId: string): Note {
    const r = this.row(noteId);
    if (r.status === 'vault') return this.present(r);
    if (this.settings().vaultBehavior === 'copy') return this.copy(noteId, 'vault');
    this.tx(() =>
      this.run(
        "UPDATE notes SET status='vault',trashed_at=NULL,expires_at=NULL,updated_at=? WHERE id=?",
        this.now(),
        noteId,
      ),
    );
    return this.present(this.row(noteId));
  }
  remove(noteId: string) {
    id(noteId);
    if (!this.one('SELECT id FROM notes WHERE id=?', noteId)) return false;
    const files = this.all('SELECT storage_name FROM attachments WHERE note_id=?', noteId);
    this.tx(() => {
      this.index(noteId, null);
      this.run('DELETE FROM notes WHERE id=?', noteId);
    });
    this.keys.get(noteId)?.fill(0);
    this.keys.delete(noteId);
    this.unlink(files.map((f) => f.storage_name));
    return true;
  }
  cleanup() {
    const expired = this.all(
      "SELECT id FROM notes WHERE status='trash' AND expires_at<=?",
      this.now(),
    );
    for (const r of expired) this.remove(r.id);
    return expired.length;
  }
  settings(patch?: Row): Settings {
    if (patch !== undefined) {
      const p = validateSettings(patch);
      if (p.shortcuts) p.shortcuts = { ...this.settings().shortcuts, ...p.shortcuts };
      this.tx(() => {
        for (const [k, v] of Object.entries(p))
          this.run(
            'INSERT INTO settings(key,value)VALUES(?,?)ON CONFLICT(key)DO UPDATE SET value=excluded.value',
            k,
            JSON.stringify(v),
          );
      });
    }
    const result = json(DEFAULTS);
    for (const r of this.all('SELECT * FROM settings'))
      if (r.key in DEFAULTS) (result as any)[r.key] = JSON.parse(r.value);
    result.shortcuts = { ...DEFAULTS.shortcuts, ...result.shortcuts };
    return result;
  }
  clips(action: string, clipId?: string): any[] {
    if (['favorite', 'toggle-favorite', 'pin'].includes(action))
      this.run('UPDATE clipboard_history SET favorite=1-favorite WHERE id=?', id(clipId));
    else if (['delete', 'remove'].includes(action))
      this.run('DELETE FROM clipboard_history WHERE id=?', id(clipId));
    else if (action === 'clear') this.run('DELETE FROM clipboard_history WHERE favorite=0');
    else if (action === 'clear-all') this.run('DELETE FROM clipboard_history');
    else if (action !== 'list') throw Error('Unsupported clipboard action');
    return this.all(
      'SELECT * FROM clipboard_history ORDER BY favorite DESC,created_at DESC,id',
    ).map((r) => ({
      id: r.id,
      text: r.text,
      html: r.html,
      createdAt: r.created_at,
      favorite: !!r.favorite,
      category: r.category,
    }));
  }
  captureClip(text: string, html = '') {
    if (
      typeof text !== 'string' ||
      typeof html !== 'string' ||
      Buffer.byteLength(text) > CONTENT ||
      Buffer.byteLength(html) > CONTENT
    )
      throw Error('Invalid clipboard content');
    if (!text && !html) return null;
    const existing = this.one(
        'SELECT id FROM clipboard_history WHERE text=? AND html=?',
        text,
        html,
      ),
      clipId = existing?.id ?? randomUUID();
    this.tx(() => {
      if (existing)
        this.run('UPDATE clipboard_history SET created_at=? WHERE id=?', this.now(), clipId);
      else
        this.run(
          'INSERT INTO clipboard_history(id,text,html,created_at,favorite,category)VALUES(?,?,?,?,0,?)',
          clipId,
          text,
          html,
          this.now(),
          /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : 'text',
        );
      this.run(
        'DELETE FROM clipboard_history WHERE favorite=0 AND id NOT IN(SELECT id FROM clipboard_history WHERE favorite=0 ORDER BY created_at DESC,id LIMIT 100)',
      );
    });
    return this.clips('list').find((c) => c.id === clipId);
  }
  history(noteId: string): any[] {
    const r = this.row(noteId);
    if (r.encrypted) this.key(noteId);
    return this.all('SELECT * FROM revisions WHERE note_id=? ORDER BY seq DESC', noteId).map(
      (rev) => {
        const p = r.encrypted
          ? decryptJson(rev.payload, this.key(noteId))
          : JSON.parse(rev.payload);
        return {
          id: rev.id,
          noteId,
          createdAt: rev.created_at,
          note: this.present(
            { ...r, type: p.type || r.type, updated_at: rev.created_at, revision: p.revision ?? 1 },
            fields(p),
          ),
        };
      },
    );
  }
  restoreRevision(noteId: string, revisionId: string) {
    const r = this.row(noteId),
      rev = this.one('SELECT * FROM revisions WHERE id=? AND note_id=?', id(revisionId), noteId);
    if (!rev) throw Error('Revision not found');
    const p = r.encrypted ? decryptJson(rev.payload, this.key(noteId)) : JSON.parse(rev.payload);
    return this.update(noteId, { ...fields(p), type: p.type || r.type });
  }
  protect(noteId: string, password: string) {
    const r = this.row(noteId),
      p = this.decode(r),
      old = r.encrypted ? this.key(noteId) : undefined,
      salt = newSalt(),
      key = deriveKey(password, salt),
      files = this.all('SELECT * FROM attachments WHERE note_id=?', noteId),
      staged: Row[] = [];
    let committed = false;
    try {
      for (const a of files) {
        const raw = fs.readFileSync(this.file(a.storage_name, true)),
          name = randomUUID() + '.bin';
        staged.push({
          a,
          name,
          metadata: encryptJson(
            old ? decryptJson(a.metadata, old, 'attachment-meta') : JSON.parse(a.metadata),
            key,
            'attachment-meta',
          ),
        });
        fs.writeFileSync(
          this.file(name),
          encrypt(
            old ? decrypt(raw.toString('utf8'), old, 'attachment-file') : raw,
            key,
            'attachment-file',
          ),
          { flag: 'wx', mode: 0o600 },
        );
      }
      this.tx(() => {
        this.run(
          'UPDATE notes SET encrypted=1,salt=?,payload=?,updated_at=? WHERE id=?',
          salt,
          encryptJson(p, key),
          this.now(),
          noteId,
        );
        for (const rev of this.all('SELECT * FROM revisions WHERE note_id=?', noteId))
          this.run(
            'UPDATE revisions SET payload=? WHERE id=?',
            encryptJson(old ? decryptJson(rev.payload, old) : JSON.parse(rev.payload), key),
            rev.id,
          );
        for (const a of staged)
          this.run(
            'UPDATE attachments SET storage_name=?,metadata=? WHERE id=?',
            a.name,
            a.metadata,
            a.a.id,
          );
        this.index(noteId, null);
      });
      committed = true;
      old?.fill(0);
      this.keys.set(noteId, key);
      this.unlink(files.map((a) => a.storage_name));
      this.scrub();
    } catch (e) {
      if (!committed) {
        key.fill(0);
        this.unlink(staged.map((a) => a.name));
      }
      throw e;
    }
    return this.present(this.row(noteId));
  }
  unlock(noteId: string, password: string) {
    const r = this.row(noteId);
    if (!r.encrypted) return this.present(r);
    const key = deriveKey(password, r.salt);
    try {
      decryptJson(r.payload, key);
    } catch {
      key.fill(0);
      throw Error('Incorrect password or damaged note');
    }
    this.keys.get(noteId)?.fill(0);
    this.keys.set(noteId, key);
    return this.present(r);
  }
  lock(noteId: string) {
    const r = this.row(noteId);
    this.keys.get(noteId)?.fill(0);
    this.keys.delete(noteId);
    return this.present(r);
  }
  addAttachment(noteId: string, source: string) {
    const r = this.row(noteId);
    if (r.encrypted) this.key(noteId);
    if (!path.isAbsolute(source)) throw Error('Attachment path must be absolute');
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size > FILE)
      throw Error('Attachments must be files of at most 25 MB');
    const bytes = fs.readFileSync(source);
    if (bytes.length > FILE) throw Error('Attachment too large');
    const a = { id: randomUUID(), name: randomUUID() + '.bin', at: this.now() },
      meta = { name: path.basename(source).replace(/\0/g, '').slice(0, 255), mime: mime(source) };
    try {
      fs.writeFileSync(
        this.file(a.name),
        r.encrypted ? encrypt(bytes, this.key(noteId), 'attachment-file') : bytes,
        { flag: 'wx', mode: 0o600 },
      );
      this.tx(() => {
        this.run(
          'INSERT INTO attachments(id,note_id,storage_name,metadata,size,created_at)VALUES(?,?,?,?,?,?)',
          a.id,
          noteId,
          a.name,
          r.encrypted
            ? encryptJson(meta, this.key(noteId), 'attachment-meta')
            : JSON.stringify(meta),
          bytes.length,
          a.at,
        );
        this.run('UPDATE notes SET updated_at=? WHERE id=?', a.at, noteId);
      });
    } catch (e) {
      this.unlink([a.name]);
      throw e;
    }
    return this.attachment(this.one('SELECT * FROM attachments WHERE id=?', a.id), r);
  }
  resolveAttachment(noteId: string, attachmentId: string) {
    const r = this.row(noteId);
    if (r.encrypted) this.key(noteId);
    const a = this.one(
      'SELECT * FROM attachments WHERE note_id=? AND id=?',
      noteId,
      id(attachmentId),
    );
    if (!a) throw Error('Attachment not found');
    return this.file(a.storage_name, true);
  }
  readAttachment(
    noteId: string,
    attachmentId: string,
  ): { data: Buffer; mime: string; name: string } {
    const filename = this.resolveAttachment(noteId, attachmentId),
      r = this.row(noteId);
    if (fs.statSync(filename).size > FILE * 1.5) throw Error('Attachment too large');
    const a = this.attachment(
        this.one('SELECT * FROM attachments WHERE note_id=? AND id=?', noteId, attachmentId),
        r,
      ),
      raw = fs.readFileSync(filename);
    return {
      data: r.encrypted ? decrypt(raw.toString('utf8'), this.key(noteId), 'attachment-file') : raw,
      mime: a.mime,
      name: a.name,
    };
  }
  exportData(ids?: string[]): any {
    this.cleanup();
    if (ids && (!Array.isArray(ids) || ids.length > 10000)) throw Error('Invalid selection');
    const selected = ids ? new Set(ids.map(id)) : null,
      notes = this.all('SELECT * FROM notes').filter((r) => !selected || selected.has(r.id)),
      set = new Set(notes.map((r) => r.id));
    return {
      format: 'aetherdesk',
      version: 1,
      createdAt: this.now(),
      notes,
      revisions: this.all('SELECT * FROM revisions ORDER BY seq')
        .filter((r) => set.has(r.note_id))
        .map(({ seq, ...r }) => r),
      attachments: this.all('SELECT * FROM attachments')
        .filter((r) => set.has(r.note_id))
        .map((r) => ({
          ...r,
          data: fs.readFileSync(this.file(r.storage_name, true)).toString('base64'),
        })),
      settings: this.settings(),
      clips: this.clips('list'),
    };
  }
  backup() {
    if (this.one('PRAGMA integrity_check')?.integrity_check !== 'ok')
      throw Error('Database integrity verification failed');
    const data = JSON.stringify(this.exportData());
    if (Buffer.byteLength(data) > BACKUP) throw Error('Backup exceeds 512 MB');
    const filename = path.join(
        this.backupRoot,
        `aetherdesk-${this.now()}-${randomUUID()}.adbackup`,
      ),
      tmp = filename + '.tmp';
    try {
      fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmp, filename);
    } catch (e) {
      try {
        fs.unlinkSync(tmp);
      } catch {}
      throw e;
    }
    const files = fs
      .readdirSync(this.backupRoot)
      .filter((n) => /^aetherdesk-\d+-[a-f0-9-]+\.adbackup$/.test(n))
      .map((n) => ({ n, time: fs.statSync(path.join(this.backupRoot, n)).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    for (const f of files.slice(this.settings().backupRetention))
      fs.unlinkSync(path.join(this.backupRoot, f.n));
    return filename;
  }
  restoreBackup(filename: string) {
    if (
      !path.isAbsolute(filename) ||
      !fs.statSync(filename).isFile() ||
      fs.statSync(filename).size > BACKUP
    )
      throw Error('Invalid backup');
    let data;
    try {
      data = JSON.parse(fs.readFileSync(filename, 'utf8'));
    } catch {
      throw Error('Invalid backup JSON');
    }
    this.importBundle(data, true);
    this.scrub();
    return this.snapshot();
  }
  importData(data: unknown): number {
    if (typeof data === 'string') {
      if (Buffer.byteLength(data) > BACKUP) throw Error('Import too large');
      data = JSON.parse(data);
    }
    if (Array.isArray(data)) {
      if (data.length > 10000) throw Error('Too many notes');
      const entries = data
          .map((p) => {
            obj(p);
            if (p.status === 'trash') return null;
            return { t: noteType(p.type || 'classic'), p: seed(p) };
          })
          .filter(Boolean),
        at = this.now();
      this.tx(() => {
        for (const e of entries) if (e) this.insert(e.t, e.p, at);
      });
      return entries.length;
    }
    return this.importBundle(data, false);
  }
  private importBundle(data: unknown, replace: boolean) {
    obj(data);
    if (
      data.format !== 'aetherdesk' ||
      data.version !== 1 ||
      !Array.isArray(data.notes) ||
      !Array.isArray(data.revisions) ||
      !Array.isArray(data.attachments) ||
      !Array.isArray(data.clips) ||
      data.notes.length > 10000 ||
      data.revisions.length > 1000000 ||
      data.attachments.length > 50000 ||
      data.clips.length > 10000 ||
      Buffer.byteLength(JSON.stringify(data)) > BACKUP
    )
      throw Error('Unsupported or damaged backup');
    const settings = validateSettings(data.settings),
      map = new Map<string, string>(),
      seen = new Set<string>(),
      notes: Row[] = [],
      at = this.now();
    for (const raw of data.notes) {
      obj(raw);
      const original = id(raw.id);
      if (seen.has(original)) throw Error('Duplicate note');
      seen.add(original);
      if (!['active', 'vault', 'trash'].includes(raw.status)) throw Error('Invalid note status');
      const deleted = raw.status === 'trash' ? time(raw.trashed_at) : null,
        expires = deleted === null ? null : deleted + DAY;
      if (expires !== null && expires <= at) continue;
      if (
        typeof raw.payload !== 'string' ||
        raw.payload.length > CONTENT * 2 ||
        !Number.isInteger(raw.revision) ||
        raw.revision < 1
      )
        throw Error('Invalid note content');
      const encrypted = raw.encrypted === 1 || raw.encrypted === true;
      if (encrypted) {
        validateSalt(raw.salt);
        validateEnvelope(raw.payload);
      } else fields(JSON.parse(raw.payload));
      const newId =
        !replace && this.one('SELECT id FROM notes WHERE id=?', original) ? randomUUID() : original;
      map.set(original, newId);
      notes.push({
        id: newId,
        type: noteType(raw.type),
        created_at: time(raw.created_at),
        updated_at: time(raw.updated_at),
        status: raw.status,
        trashed_at: deleted,
        expires_at: expires,
        revision: raw.revision,
        encrypted: encrypted ? 1 : 0,
        salt: encrypted ? raw.salt : null,
        payload: raw.payload,
        visual: visual(fields(JSON.parse(raw.visual || '{}'))),
      });
    }
    const byId = new Map(notes.map((n) => [n.id, n])),
      revisions: Row[] = [],
      files: { r: Row; bytes: Buffer }[] = [];
    for (const raw of data.revisions) {
      obj(raw);
      const noteId = map.get(id(raw.note_id));
      if (!noteId) continue;
      if (typeof raw.payload !== 'string' || raw.payload.length > CONTENT * 2)
        throw Error('Invalid revision');
      if (byId.get(noteId)!.encrypted) validateEnvelope(raw.payload);
      else fields(JSON.parse(raw.payload));
      revisions.push({
        id: randomUUID(),
        note_id: noteId,
        created_at: time(raw.created_at),
        payload: raw.payload,
      });
    }
    for (const raw of data.attachments) {
      obj(raw);
      const noteId = map.get(id(raw.note_id));
      if (!noteId) continue;
      if (
        typeof raw.data !== 'string' ||
        raw.data.length > FILE * 2 ||
        typeof raw.metadata !== 'string' ||
        raw.metadata.length > 16384 ||
        !Number.isSafeInteger(raw.size) ||
        raw.size < 0 ||
        raw.size > FILE
      )
        throw Error('Invalid attachment');
      const bytes = Buffer.from(raw.data, 'base64');
      if (bytes.toString('base64') !== raw.data || bytes.length > FILE * 1.5)
        throw Error('Invalid attachment encoding');
      if (byId.get(noteId)!.encrypted) {
        validateEnvelope(raw.metadata);
        validateEnvelope(bytes.toString('utf8'));
      } else {
        const m = JSON.parse(raw.metadata);
        obj(m);
        if (
          typeof m.name !== 'string' ||
          m.name.length > 255 ||
          typeof m.mime !== 'string' ||
          m.mime.length > 255 ||
          bytes.length !== raw.size
        )
          throw Error('Invalid attachment metadata');
      }
      files.push({
        r: {
          id: randomUUID(),
          note_id: noteId,
          storage_name: randomUUID() + '.bin',
          metadata: raw.metadata,
          size: raw.size,
          created_at: time(raw.created_at),
        },
        bytes,
      });
    }
    const clips = data.clips.map((c: any) => {
        obj(c);
        if (
          typeof c.text !== 'string' ||
          typeof c.html !== 'string' ||
          Buffer.byteLength(c.text) > CONTENT ||
          Buffer.byteLength(c.html) > CONTENT ||
          typeof c.category !== 'string' ||
          !/^[a-z]{1,32}$/.test(c.category)
        )
          throw Error('Invalid clipboard item');
        return {
          id: randomUUID(),
          text: c.text,
          html: c.html,
          created_at: time(c.createdAt),
          favorite: c.favorite ? 1 : 0,
          category: c.category,
        };
      }),
      oldFiles = replace
        ? this.all('SELECT storage_name FROM attachments').map((r) => r.storage_name)
        : [],
      staged: string[] = [];
    try {
      for (const f of files) {
        staged.push(f.r.storage_name);
        fs.writeFileSync(this.file(f.r.storage_name), f.bytes, { flag: 'wx', mode: 0o600 });
      }
      this.tx(() => {
        if (replace)
          this.db.exec(
            'DELETE FROM note_search;DELETE FROM notes;DELETE FROM tags;DELETE FROM settings;DELETE FROM clipboard_history;',
          );
        for (const n of notes) {
          this.run(
            'INSERT INTO notes(id,type,created_at,updated_at,status,trashed_at,expires_at,revision,encrypted,salt,payload,visual)VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            n.id,
            n.type,
            n.created_at,
            n.updated_at,
            n.status,
            n.trashed_at,
            n.expires_at,
            n.revision,
            n.encrypted,
            n.salt,
            n.payload,
            n.visual,
          );
          this.index(n.id, n.encrypted ? null : fields(JSON.parse(n.payload)));
        }
        for (const r of revisions)
          this.run(
            'INSERT INTO revisions(id,note_id,created_at,payload)VALUES(?,?,?,?)',
            r.id,
            r.note_id,
            r.created_at,
            r.payload,
          );
        for (const { r } of files)
          this.run(
            'INSERT INTO attachments(id,note_id,storage_name,metadata,size,created_at)VALUES(?,?,?,?,?,?)',
            r.id,
            r.note_id,
            r.storage_name,
            r.metadata,
            r.size,
            r.created_at,
          );
        if (replace)
          for (const [k, v] of Object.entries(settings))
            this.run(
              'INSERT INTO settings(key,value)VALUES(?,?)ON CONFLICT(key)DO UPDATE SET value=excluded.value',
              k,
              JSON.stringify(v),
            );
        for (const c of clips)
          this.run(
            'INSERT INTO clipboard_history(id,text,html,created_at,favorite,category)VALUES(?,?,?,?,?,?)',
            c.id,
            c.text,
            c.html,
            c.created_at,
            c.favorite,
            c.category,
          );
      });
    } catch (e) {
      this.unlink(staged);
      throw e;
    }
    if (replace) {
      for (const k of this.keys.values()) k.fill(0);
      this.keys.clear();
      this.unlink(oldFiles);
    }
    return notes.length;
  }
  private scrub() {
    this.db.exec(
      "INSERT INTO note_search(note_search)VALUES('rebuild');PRAGMA wal_checkpoint(TRUNCATE);VACUUM;PRAGMA wal_checkpoint(TRUNCATE);",
    );
  }
  close() {
    if (this.closed) return;
    for (const k of this.keys.values()) k.fill(0);
    this.keys.clear();
    this.db.close();
    this.closed = true;
  }
}
