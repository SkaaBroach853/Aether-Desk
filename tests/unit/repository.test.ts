import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Repository } from '../../apps/desktop/electron/repository';
const DAY = 86400000,
  PASSWORD = 'test password with spaces';
let root: string, repo: Repository, now: number;
const note = (seed: Record<string, unknown> = {}) => repo.create('classic', seed),
  get = (id: string) => repo.snapshot().notes.find((n) => n.id === id);
const source = (text: string) => {
  const f = path.join(root, randomUUID() + '.txt');
  fs.writeFileSync(f, text);
  return f;
};
beforeEach(() => {
  const base = 'D:/AetherDesk/storage/cache/unit-tests';
  fs.mkdirSync(base, { recursive: true });
  root = fs.mkdtempSync(path.join(base, 'repository-'));
  now = 1800000000000;
  repo = new Repository(root, () => now);
});
afterEach(() => {
  repo?.close();
  const absolute = path.resolve(root);
  if (!absolute.startsWith(path.resolve('D:/AetherDesk/storage/cache/unit-tests') + path.sep))
    throw Error('Unsafe test cleanup');
  fs.rmSync(absolute, { recursive: true, force: true });
});
describe('durable note lifecycle', () => {
  it('creates the full shape in the database directory', () => {
    const n = repo.create();
    expect(n).toMatchObject({
      type: 'classic',
      html: '',
      text: '',
      tasks: [],
      ink: [],
      color: '#f5e7a3',
      status: 'active',
      deletedAt: null,
      expiresAt: null,
      revision: 1,
      isLocked: false,
    });
    expect(repo.databasePath).toBe(path.join(root, 'database', 'aether.sqlite'));
    expect(repo.snapshot().storagePath).toBe(path.resolve(root));
  });
  it('persists content tasks geometry and settings on restart', () => {
    const n = note({
      text: 'Hello',
      html: '<p>Hello</p>',
      tasks: [{ id: 'task-1', text: 'Read', done: false }],
      x: -250,
      width: 450,
      locked: true,
      tags: ['alpha'],
    });
    repo.settings({ fontSize: 20, theme: 'dark' });
    repo.close();
    repo = new Repository(root, () => now);
    expect(get(n.id)).toMatchObject({
      text: 'Hello',
      tasks: [{ text: 'Read', done: false }],
      x: -250,
      width: 450,
      locked: true,
      tags: ['alpha'],
    });
    expect(repo.settings().fontSize).toBe(20);
  });
  it('never expires active notes', () => {
    const n = note();
    now += 3650 * DAY;
    expect(repo.cleanup()).toBe(0);
    expect(get(n.id)?.expiresAt).toBeNull();
  });
  it('never expires permanent vault notes', () => {
    const n = note();
    repo.vault(n.id);
    now += 3650 * DAY;
    expect(repo.cleanup()).toBe(0);
    expect(get(n.id)).toMatchObject({ status: 'vault', expiresAt: null });
  });
  it('expires only at exactly deletedAt + 24 hours', () => {
    const n = note(),
      at = now;
    expect(repo.trash(n.id)).toMatchObject({ status: 'trash', deletedAt: at, expiresAt: at + DAY });
    now += DAY - 1;
    expect(get(n.id)).toBeDefined();
    now++;
    expect(repo.cleanup()).toBe(1);
    expect(get(n.id)).toBeUndefined();
  });
  it('does not extend expiry on repeated trash', () => {
    const n = note(),
      a = repo.trash(n.id);
    now += DAY / 2;
    expect(repo.trash(n.id).expiresAt).toBe(a.expiresAt);
  });
  it('clears timestamps on restore and survives years', () => {
    const n = note();
    repo.trash(n.id);
    now += DAY - 1;
    repo.restore(n.id);
    now += 3650 * DAY;
    expect(get(n.id)).toMatchObject({ status: 'active', expiresAt: null, deletedAt: null });
  });
  it('cleans overdue trash when reopened', () => {
    const n = note();
    repo.trash(n.id);
    repo.close();
    now += DAY;
    repo = new Repository(root, () => now);
    expect(get(n.id)).toBeUndefined();
  });
  it('uses deliberate deletion time for a vault note', () => {
    const n = note();
    repo.vault(n.id);
    now += 100 * DAY;
    expect(repo.trash(n.id).expiresAt).toBe(now + DAY);
  });
  it('copies to vault when configured', () => {
    repo.settings({ vaultBehavior: 'copy' });
    const n = note({ text: 'original' }),
      v = repo.vault(n.id);
    expect(v.id).not.toBe(n.id);
    expect(v.status).toBe('vault');
    expect(get(n.id)?.status).toBe('active');
  });
  it('rejects direct lifecycle mutation through update', () => {
    const n = note();
    expect(() => repo.update(n.id, { status: 'vault' })).toThrow();
    expect(get(n.id)?.status).toBe('active');
  });
});
describe('copies and revision history', () => {
  it('keeps content history while repositioning and pinning notes', () => {
    const n = note({ text: 'A lasting thought' });
    for (let i = 0; i < 120; i++) repo.update(n.id, { x: i, pinned: !!(i % 2) });
    expect(repo.history(n.id)).toHaveLength(1);
    expect(get(n.id)?.revision).toBe(1);
  });
  it('preserves raw text when switching back to a rich template', () => {
    const n = repo.create('code', { text: 'const original = 1;' });
    repo.update(n.id, { text: 'const updated = 2;' });
    const changed = repo.update(n.id, { type: 'classic' });
    expect(changed.html).toContain('const updated = 2;');
  });
  it('duplicates with unique task, stroke, note and attachment ids', () => {
    const n = note({
      text: 'copy',
      tasks: [{ id: 'task-1', text: 'Read', done: false }],
      ink: [
        {
          id: 'stroke-1',
          tool: 'pen',
          color: '#000000',
          width: 3,
          opacity: 1,
          points: [{ x: 1, y: 2, pressure: 0.5 }],
        },
      ],
    });
    const a = repo.addAttachment(n.id, source('bytes')),
      copy = repo.duplicate(n.id);
    expect(copy.id).not.toBe(n.id);
    expect(copy.tasks[0].id).not.toBe(n.tasks[0].id);
    expect(copy.ink[0].id).not.toBe(n.ink[0].id);
    expect(copy.attachments[0].id).not.toBe(a.id);
    repo.remove(n.id);
    expect(repo.readAttachment(copy.id, copy.attachments[0].id).data.toString()).toBe('bytes');
  });
  it('restores a revision and retains all history', () => {
    const n = note({ text: 'first' });
    now++;
    repo.update(n.id, { text: 'second' });
    const first = repo.history(n.id).find((r) => r.note.text === 'first');
    now++;
    expect(repo.restoreRevision(n.id, first.id)).toMatchObject({ text: 'first', revision: 3 });
    expect(repo.history(n.id)).toHaveLength(3);
  });
});
describe('backup restoration', () => {
  it('does not resurrect expired trash from old backup', () => {
    const active = note(),
      discarded = note();
    repo.trash(discarded.id);
    const backup = repo.backup();
    now += DAY;
    const later = note();
    repo.restoreBackup(backup);
    expect(get(active.id)).toBeDefined();
    expect(get(discarded.id)).toBeUndefined();
    expect(get(later.id)).toBeUndefined();
  });
  it('restores active and vault notes after years', () => {
    const active = note(),
      saved = note();
    repo.vault(saved.id);
    const backup = repo.backup();
    now += 3650 * DAY;
    repo.restoreBackup(backup);
    expect(get(active.id)?.expiresAt).toBeNull();
    expect(get(saved.id)?.status).toBe('vault');
  });
  it('round trips managed attachments', () => {
    const n = note();
    repo.addAttachment(n.id, source('round trip'));
    const backup = repo.backup();
    repo.remove(n.id);
    repo.restoreBackup(backup);
    const a = get(n.id)!.attachments[0];
    expect(repo.readAttachment(n.id, a.id).data.toString()).toBe('round trip');
  });
  it('enforces configurable backup count', () => {
    repo.settings({ backupRetention: 2 });
    note();
    repo.backup();
    now += 1000;
    repo.backup();
    now += 1000;
    const latest = repo.backup();
    expect(
      fs.readdirSync(path.join(root, 'backups')).filter((n) => n.endsWith('.adbackup')),
    ).toHaveLength(2);
    expect(fs.existsSync(latest)).toBe(true);
  });
  it('leaves data and attachments intact on malformed bundle', () => {
    const n = note({ text: 'keep' });
    repo.addAttachment(n.id, source('keep attachment'));
    const data = repo.exportData();
    data.attachments[0].data = '%%%';
    const files = fs.readdirSync(path.join(root, 'attachments'));
    expect(() => repo.importData(data)).toThrow();
    expect(get(n.id)?.text).toBe('keep');
    expect(fs.readdirSync(path.join(root, 'attachments'))).toEqual(files);
  });
  it('imports colliding ids as separate notes', () => {
    const n = note({ text: 'copy' });
    expect(repo.importData(repo.exportData([n.id]))).toBe(1);
    expect(repo.snapshot().notes).toHaveLength(2);
  });
});
describe('authenticated encryption', () => {
  it('persists encrypted note geometry without unlocking content', () => {
    const n = note({ text: 'private' });
    repo.protect(n.id, PASSWORD);
    repo.lock(n.id);
    const moved = repo.update(n.id, { x: 100, y: 200, pinned: true });
    expect(moved).toMatchObject({ x: 100, y: 200, pinned: true, isLocked: true });
    expect(repo.unlock(n.id, PASSWORD)).toMatchObject({
      text: 'private',
      x: 100,
      y: 200,
      pinned: true,
    });
  });
  it('removes note and revision plaintext from current db and backup', () => {
    const sentinel = 'privateSentinelAlphabet987654321',
      n = note({ title: sentinel, text: sentinel, html: '<p>' + sentinel + '</p>' });
    repo.update(n.id, { text: sentinel + 'second' });
    repo.protect(n.id, PASSWORD);
    const backup = repo.backup();
    const bytes = Buffer.concat(
      [repo.databasePath, repo.databasePath + '-wal', backup]
        .filter(fs.existsSync)
        .map((f) => fs.readFileSync(f)),
    )
      .toString('latin1')
      .toLowerCase();
    expect(bytes.includes(sentinel.toLowerCase())).toBe(false);
    expect(bytes.includes(PASSWORD)).toBe(false);
  });
  it('rejects wrong password after restart and unlocks correct password', () => {
    const n = note({ text: 'hidden' });
    repo.protect(n.id, PASSWORD);
    repo.close();
    repo = new Repository(root, () => now);
    expect(get(n.id)).toMatchObject({ isLocked: true, text: '', encrypted: true });
    expect(() => repo.unlock(n.id, 'wrong password')).toThrow();
    expect(repo.unlock(n.id, PASSWORD)).toMatchObject({ isLocked: false, text: 'hidden' });
  });
  it('keeps position lock independent from password lock', () => {
    const n = note({ locked: true, x: -100 });
    repo.protect(n.id, PASSWORD);
    expect(repo.lock(n.id)).toMatchObject({ locked: true, isLocked: true, x: -100 });
    expect(repo.unlock(n.id, PASSWORD)).toMatchObject({ locked: true, isLocked: false });
  });
  it('does not share mutable key buffers across duplicated encrypted notes', () => {
    const n = note({ text: 'hidden copy' });
    repo.protect(n.id, PASSWORD);
    const copy = repo.duplicate(n.id);
    repo.lock(n.id);
    expect(get(copy.id)).toMatchObject({ text: 'hidden copy', isLocked: false });
    repo.lock(copy.id);
    expect(repo.unlock(copy.id, PASSWORD).text).toBe('hidden copy');
  });
  it('encrypts managed attachments and restores the encrypted bytes', () => {
    const n = note(),
      sentinel = 'PRIVATE_FILE_SENTINEL_123abc';
    repo.addAttachment(n.id, source(sentinel));
    repo.protect(n.id, PASSWORD);
    for (const file of fs.readdirSync(path.join(root, 'attachments')))
      expect(
        fs.readFileSync(path.join(root, 'attachments', file)).includes(Buffer.from(sentinel)),
      ).toBe(false);
    const backup = repo.backup();
    repo.restoreBackup(backup);
    expect(get(n.id)?.isLocked).toBe(true);
    repo.unlock(n.id, PASSWORD);
    expect(repo.readAttachment(n.id, get(n.id)!.attachments[0].id).data.toString()).toBe(sentinel);
  });
});
describe('validation and clipboard', () => {
  it('fills compatible partial imported payloads before presentation and duplication', () => {
    const original = note(),
      bundle = repo.exportData([original.id]);
    bundle.notes[0].payload = JSON.stringify({ title: 'Partial note' });
    repo.remove(original.id);
    expect(repo.importData(bundle)).toBe(1);
    expect(get(original.id)).toMatchObject({
      title: 'Partial note',
      text: '',
      tasks: [],
      ink: [],
      tags: [],
    });
    expect(repo.duplicate(original.id)).toMatchObject({ tasks: [], ink: [] });
  });
  it('rejects malformed task dates and priorities atomically', () => {
    const task = { id: 'task-1', text: 'Deadline', done: false, due: '' },
      n = note({ tasks: [task] });
    const bundle = repo.exportData([n.id]);
    const payload = JSON.parse(bundle.notes[0].payload);
    payload.tasks[0].due = { date: 'tomorrow' };
    bundle.notes[0].payload = JSON.stringify(payload);
    expect(() => repo.importData(bundle)).toThrow('Invalid task');
    expect(() => repo.update(n.id, { tasks: [{ ...task, due: 'not a date' }] })).toThrow(
      'Invalid task',
    );
    expect(() => repo.update(n.id, { tasks: [{ ...task, priority: 'unexpected' }] })).toThrow(
      'Invalid task',
    );
    expect(repo.snapshot().notes).toHaveLength(1);
    expect(get(n.id)?.tasks).toEqual([task]);
  });
  it('rejects out-of-range pressure and malformed tilt without replacing saved ink', () => {
    const stroke = {
        id: 'stroke-1',
        tool: 'pen',
        color: '#123456',
        width: 4,
        opacity: 1,
        points: [{ x: 1, y: 2, pressure: 0.5, tiltX: 10, tiltY: -5 }],
      },
      n = note({ ink: [stroke] });
    for (const point of [
      { ...stroke.points[0], pressure: 2 },
      { ...stroke.points[0], tiltX: 'bad' },
      { ...stroke.points[0], tiltY: 91 },
    ]) {
      expect(() => repo.update(n.id, { ink: [{ ...stroke, points: [point] }] })).toThrow(
        'Invalid ink point',
      );
    }
    expect(get(n.id)?.ink).toEqual([stroke]);
  });
  it('treats SQL syntax as note content', () => {
    const attack = "x'); DROP TABLE notes; --",
      n = note({ text: attack, tags: [attack] });
    expect(get(n.id)?.text).toBe(attack);
    note();
    expect(repo.snapshot().notes).toHaveLength(2);
  });
  it('rejects injected ids and traversal', () => {
    const n = note();
    expect(() => repo.update("x';DROP TABLE notes", { text: 'bad' })).toThrow();
    expect(() => repo.resolveAttachment(n.id, '../../database/aether.sqlite')).toThrow();
  });
  it('does not expose an attachment through a different note', () => {
    const owner = note(),
      other = note(),
      a = repo.addAttachment(owner.id, source('owner'));
    expect(() => repo.readAttachment(other.id, a.id)).toThrow();
  });
  it('validates entire array import before committing', () => {
    note();
    expect(() =>
      repo.importData([{ type: 'classic', text: 'first' }, { type: 'unknown' }]),
    ).toThrow();
    expect(repo.snapshot().notes).toHaveLength(1);
  });
  it('merges shortcuts and rejects unknown settings atomically', () => {
    repo.settings({ shortcuts: { new: 'Control+Shift+N' } });
    expect(repo.settings().shortcuts.clipboard).toBe('Control+Alt+V');
    expect(() => repo.settings({ theme: 'dark', unknown: true })).toThrow();
    expect(repo.settings().theme).toBe('light');
  });
  it('deduplicates clips and preserves favorites when clearing', () => {
    const a = repo.captureClip('https://example.com');
    now++;
    expect(repo.captureClip('https://example.com').id).toBe(a.id);
    expect(repo.clips('list')).toHaveLength(1);
    repo.clips('favorite', a.id);
    repo.captureClip('temporary');
    repo.clips('clear');
    expect(repo.clips('list')).toMatchObject([{ id: a.id, favorite: true, category: 'link' }]);
    expect(() => repo.clips('unknown')).toThrow();
  });
  it('serializes vector ink with hardware pressure and tilt', () => {
    const n = note({
      ink: [
        {
          id: 'stroke-1',
          tool: 'pencil',
          color: '#123456',
          width: 4,
          opacity: 0.6,
          points: [{ x: 1, y: 2, pressure: 0.4, tiltX: 10, tiltY: -5 }],
        },
      ],
    });
    repo.close();
    repo = new Repository(root, () => now);
    expect(get(n.id)?.ink).toEqual(n.ink);
    expect(() => repo.update(n.id, { ink: [{ id: 'bad', points: [{ x: NaN }] }] })).toThrow();
  });
});
