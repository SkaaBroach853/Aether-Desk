import React, { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronDown,
  Clipboard,
  Copy,
  FileText,
  Folder,
  History,
  LayoutGrid,
  List,
  LockKeyhole,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  Undo2,
  X,
  PencilLine,
  Command,
  ShieldCheck,
} from 'lucide-react';
import {
  COLORS,
  NOTE_TYPES,
  type Note,
  type NoteType,
  type Settings,
  type Snapshot,
} from '../../../packages/shared/types';
import NoteEditor from './components/NoteEditor';
import FallingPaper from './components/FallingPaper';
import { inkPath } from './components/InkCanvas';
import { templateSeed } from '../../../packages/editor/templates';
import { readableInk } from '../../../packages/ui/color';
const useUI = create<{
  section: string;
  view: string;
  navigate: (section: string) => void;
  setView: (view: string) => void;
}>((set) => ({
  section: 'space',
  view: 'grid',
  navigate: (section) => set({ section }),
  setView: (view) => set({ view }),
}));
const navigation = [
  ['space', 'Aether Space', LayoutGrid],
  ['favorites', 'Favorites', Star],
  ['pinned', 'Pinned notes', Pin],
  ['checklist', 'Checklists', CheckCheck],
  ['clipboard', 'Aether Clip', Clipboard],
  ['vault', 'The Aether Vault', Archive],
  ['trash', 'The Drop Zone', Trash2],
] as const;
const textOf = (n: Note) => [n.text, ...n.tasks.map((t) => t.text)].join('\n');
const date = (n: number) =>
  new Date(n).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function Logo() {
  return (
    <span className="brand-mark">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M5 40 21 6h10L16 40Z" fill="currentColor" />
        <path
          d="M21 6h10c18 0 22 34 1 34H20l4-9h7c8 0 7-16 1-16h-7Z"
          fill="currentColor"
          opacity=".65"
        />
        <path d="m21 6 4 9 6-9Z" fill="#d2dfae" />
      </svg>
    </span>
  );
}
function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button className="icon-button" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLElement>('input,button,select,textarea')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      }
      if (e.key === 'Tab') {
        const els = [
            ...ref.current!.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input,select,textarea,[tabindex="0"]',
            ),
          ],
          first = els[0],
          last = els.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      previous?.focus();
    };
  }, []);
  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={'dialog ' + (wide ? 'wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <IconButton label="Close dialog" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        {children}
      </div>
    </motion.div>
  );
}
export default function App() {
  const { section, view, navigate, setView } = useUI(),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all'),
    [sort, setSort] = useState('updated'),
    [editorId, setEditorId] = useState<string | null>(null),
    [modal, setModal] = useState(''),
    [toast, setToast] = useState<{
      text: string;
      undo?: () => void;
      error?: boolean;
      actionLabel?: string;
    } | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [menu, setMenu] = useState<string | null>(null),
    [password, setPassword] = useState(''),
    [protectedId, setProtectedId] = useState<string | null>(null),
    [history, setHistory] = useState<any[]>([]),
    [now, setNow] = useState(Date.now()),
    [falling, setFalling] = useState<Note | null>(null),
    [busy, setBusy] = useState(false),
    [command, setCommand] = useState('');
  const floatingId = useRef(new URLSearchParams(location.search).get('note')).current,
    inflight = useRef(new Set<Promise<unknown>>()),
    pending = useRef(new Map<string, { patch: Partial<Note>; serial: number }>()),
    serial = useRef(0),
    snapshotRef = useRef(snapshot),
    captureClicks = useRef(false);
  snapshotRef.current = snapshot;
  const notify = useCallback(
    (text: string, error = false, undo?: () => void, actionLabel?: string) => {
      setToast({ text, error, undo, actionLabel });
    },
    [],
  );
  const reload = useCallback(async () => {
    const s = await window.aether.snapshot();
    setSnapshot({
      ...s,
      notes: s.notes.map((n) => ({ ...n, ...pending.current.get(n.id)?.patch })),
    });
  }, []);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, message?: string): Promise<T | undefined> => {
      try {
        const result = await fn();
        await reload();
        if (message && result !== null && result !== false) notify(message);
        return result;
      } catch (e) {
        notify(e instanceof Error ? e.message : String(e), true);
        return undefined;
      }
    },
    [reload, notify],
  );
  useEffect(() => {
    void reload().catch((e) => notify(String(e), true));
    const stop = window.aether.onChanged(() => {
      void reload().catch((e) => notify(String(e), true));
    });
    const commands = window.aether.onCommand((c) => {
      if (['vault', 'trash', 'clipboard'].includes(c)) navigate(c);
      if (c === 'clips') navigate('clipboard');
      if (c.startsWith('deleted:')) {
        const id = c.slice(8);
        notify('Note moved to The Drop Zone.', false, () => void window.aether.restore(id));
      }
      if (c === 'gravity') {
        document.body.classList.add('gravity-dropping');
      }
      if (c === 'search' || c === 'palette') {
        setModal('commands');
        setCommand('');
      }
    });
    const clock = setInterval(() => setNow(Date.now()), 10000);
    return () => {
      stop();
      commands();
      clearInterval(clock);
    };
  }, [reload, navigate, notify]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 10000 : 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const s = snapshot?.settings;
    if (!s) return;
    const apply = () => {
      document.documentElement.dataset.theme =
        s.theme === 'system'
          ? matchMedia('(prefers-color-scheme:dark)').matches
            ? 'dark'
            : 'light'
          : s.theme;
      document.documentElement.dataset.motion = s.motion;
      document.documentElement.style.setProperty('--font-size', s.fontSize + 'px');
    };
    apply();
    const media = matchMedia('(prefers-color-scheme:dark)');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [snapshot?.settings]);
  useEffect(() => {
    (window as any).__aetherDrain = drain;
    return () => {
      delete (window as any).__aetherDrain;
    };
  }, []);
  const patch = useCallback(
    (noteId: string, p: Partial<Note>) => {
      const token = ++serial.current;
      pending.current.set(noteId, {
        patch: { ...pending.current.get(noteId)?.patch, ...p },
        serial: token,
      });
      setSnapshot((s) =>
        s ? { ...s, notes: s.notes.map((n) => (n.id === noteId ? { ...n, ...p } : n)) } : s,
      );
      const promise = window.aether
        .update(noteId, pending.current.get(noteId)!.patch)
        .then(() => {
          if (pending.current.get(noteId)?.serial === token) pending.current.delete(noteId);
        })
        .catch((e) => {
          notify(
            'Save failed: ' + String(e),
            true,
            () => {
              void drain()
                .then(() => {
                  notify('All changes saved locally.');
                  void reload();
                })
                .catch((error) => notify('Still unable to save: ' + String(error), true));
            },
            'Retry',
          );
          throw e;
        })
        .finally(() => inflight.current.delete(promise));
      inflight.current.add(promise);
      void promise.catch(() => {});
    },
    [notify, reload],
  );
  async function drain() {
    await Promise.all([...inflight.current]);
    for (const noteId of [...pending.current.keys()]) {
      const entry = pending.current.get(noteId);
      if (!entry) continue;
      await window.aether.update(noteId, entry.patch);
      if (pending.current.get(noteId)?.serial === entry.serial) pending.current.delete(noteId);
    }
    await Promise.all([...inflight.current]);
    if (pending.current.size) throw Error('Some edits are not saved. Retry saving before closing.');
  }
  const createNote = useCallback(
    async (type: NoteType = 'classic') => {
      const seed = templateSeed(type);
      if (type === 'clipboard') {
        const clip = await run(() => window.aether.readClipboard());
        if (!clip) return;
        seed.text = clip.text;
        seed.html = clip.html || '<p>' + escapeHTML(clip.text) + '</p>';
      }
      const n = await run(() => window.aether.create(type, seed));
      if (n) {
        setEditorId(n.id);
        setModal('');
        navigate('space');
        if (type === 'secret') {
          setProtectedId(n.id);
          setPassword('');
          setModal('password');
        }
      }
    },
    [run, navigate],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setModal((m) => (m === 'commands' ? '' : 'commands'));
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void createNote();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [createNote]);
  const remove = async (n: Note) => {
    try {
      await drain();
      const trashed = await window.aether.trash(n.id);
      await reload();
      setEditorId(null);
      setMenu(null);
      if (
        snapshot?.settings.motion !== 'off' &&
        !matchMedia('(prefers-reduced-motion:reduce)').matches
      )
        setFalling(n);
      notify(
        'Note landed in The Drop Zone. Recover it within 24 hours.',
        false,
        () => void run(() => window.aether.restore(trashed.id), 'Note restored.'),
      );
    } catch (e) {
      notify(String(e), true);
    }
  };
  const open = (n: Note) => {
    if (n.isLocked) {
      setProtectedId(n.id);
      setPassword('');
      setModal('password');
    } else setEditorId(n.id);
  };
  const archive = async (n: Note) => {
    await drain();
    await run(
      () => (n.status === 'vault' ? window.aether.restore(n.id) : window.aether.vault(n.id)),
      n.status === 'vault' ? 'Note returned to your space.' : 'Safely kept in The Aether Vault.',
    );
    setEditorId(null);
    setMenu(null);
  };
  const note = snapshot?.notes.find((n) => n.id === (floatingId || editorId));
  const active = snapshot?.notes.filter((n) => n.status === 'active') || [];
  const notes = (snapshot?.notes || [])
    .filter((n) =>
      section === 'trash'
        ? n.status === 'trash'
        : section === 'vault'
          ? n.status === 'vault'
          : n.status === 'active' &&
            (section === 'favorites'
              ? n.favorite
              : section === 'pinned'
                ? n.pinned
                : section === 'checklist'
                  ? n.type === 'checklist'
                  : true),
    )
    .filter(
      (n) =>
        (filter === 'all' || n.type === filter) &&
        [n.title, n.text, n.folder, ...n.tags, ...n.tasks.map((t) => t.text)]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : sort === 'created'
          ? b.createdAt - a.createdAt
          : b.updatedAt - a.updatedAt,
    );
  const saveSettings = (p: Partial<Settings>) => void run(() => window.aether.settings(p));
  const count = (s: string) =>
    s === 'space'
      ? active.length
      : s === 'favorites'
        ? active.filter((n) => n.favorite).length
        : s === 'pinned'
          ? active.filter((n) => n.pinned).length
          : s === 'checklist'
            ? active.filter((n) => n.type === 'checklist').length
            : s === 'clipboard'
              ? snapshot?.clips.length || 0
              : snapshot?.notes.filter((n) => n.status === s).length || 0;
  const editorView =
    note && !note.isLocked ? (
      <>
        <div className="editor-tools">
          <span>
            <Logo />
            {note.status === 'vault' ? 'The Aether Vault' : 'A little space, all yours.'}
          </span>
          <div>
            <IconButton
              label="Save as custom template"
              onClick={() =>
                void drain().then(() =>
                  run(async () => {
                    const copy = await window.aether.duplicate(note.id);
                    await window.aether.update(copy.id, {
                      folder: 'Templates',
                      tags: [...new Set([...copy.tags, 'template'])],
                    });
                    return window.aether.vault(copy.id);
                  }, 'Custom template saved. Find it under Templates or in the Vault.'),
                )
              }
            >
              <Sparkles size={16} />
            </IconButton>
            {note.encrypted && (
              <IconButton
                label="Lock encrypted note"
                onClick={() =>
                  void drain()
                    .then(() => run(() => window.aether.windowAction('lock', note.id)))
                    .then(() => setEditorId(null))
                    .catch((e) => notify(String(e), true))
                }
              >
                <ShieldCheck size={16} />
              </IconButton>
            )}
            <IconButton
              label="Version history"
              onClick={() => {
                void run(() => window.aether.history(note.id)).then((h) => {
                  if (h) {
                    setHistory(h);
                    setModal('history');
                  }
                });
              }}
            >
              <History size={16} />
            </IconButton>
            <IconButton
              label="Password protection"
              onClick={() => {
                setProtectedId(note.id);
                setPassword('');
                setModal('password');
              }}
            >
              <LockKeyhole size={16} />
            </IconButton>
            <IconButton
              label="Favorite note"
              onClick={() => patch(note.id, { favorite: !note.favorite })}
            >
              <Star size={16} fill={note.favorite ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
        </div>
        <NoteEditor
          key={note.id}
          note={note}
          floating={!!floatingId}
          onChange={(p) => patch(note.id, p)}
          onClose={() => {
            void drain()
              .then(() => (floatingId ? window.aether.closeNote(note.id) : setEditorId(null)))
              .catch((e) => notify(String(e), true));
          }}
          onDelete={() => void remove(note)}
          onDuplicate={() =>
            void drain()
              .then(() =>
                run(() => window.aether.duplicate(note.id), 'A second sheet, ready for you.'),
              )
              .then((n) => {
                if (n) setEditorId(n.id);
              })
          }
          onVault={() => void archive(note)}
          onFloat={() => void drain().then(() => run(() => window.aether.openNote(note.id)))}
        />
        <div className="editor-metadata">
          <label>
            <Folder size={14} />
            <input
              aria-label="Note folder"
              maxLength={200}
              placeholder="Folder"
              value={note.folder}
              onChange={(e) => patch(note.id, { folder: e.target.value })}
            />
          </label>
          <label>
            #
            <input
              aria-label="Note tags"
              placeholder="Tags, separated by commas"
              defaultValue={note.tags.join(', ')}
              onBlur={(e) =>
                patch(note.id, {
                  tags: e.target.value
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <span>{pending.current.has(note.id) ? 'Saving…' : 'Saved locally'}</span>
        </div>
      </>
    ) : null;
  const card = (n: Note, i: number) => (
    <article
      key={n.id}
      data-note-id={n.id}
      className={'note-card material-' + n.material + (selected.includes(n.id) ? ' selected' : '')}
      style={
        {
          '--paper': n.color,
          color: readableInk(n.color, n.material),
          '--tilt': `${n.rotation || ((i % 5) - 2) * 0.6}deg`,
        } as React.CSSProperties
      }
    >
      <div className="card-top">
        <input
          type="checkbox"
          aria-label={'Select ' + n.title}
          checked={selected.includes(n.id)}
          onChange={(e) =>
            setSelected((s) => (e.target.checked ? [...s, n.id] : s.filter((id) => id !== n.id)))
          }
        />
        <span className="note-kind">
          {n.type === 'checklist' ? (
            <CheckCheck size={13} />
          ) : n.ink.length ? (
            <PencilLine size={13} />
          ) : (
            <StickyNote size={13} />
          )}{' '}
          {NOTE_TYPES.find((t) => t.id === n.type)?.label.toUpperCase()}
        </span>
        <div className="card-actions">
          {n.favorite && <Star size={12} fill="currentColor" />}
          <IconButton
            label={n.pinned ? 'Unpin note' : 'Pin note'}
            onClick={() => patch(n.id, { pinned: !n.pinned })}
          >
            <Pin size={14} fill={n.pinned ? 'currentColor' : 'none'} />
          </IconButton>
          <IconButton label="Note actions" onClick={() => setMenu(menu === n.id ? null : n.id)}>
            <MoreHorizontal size={17} />
          </IconButton>
        </div>
      </div>
      <button className="note-open" onClick={() => open(n)} disabled={n.status === 'trash'}>
        <h3>{n.title || 'Untitled note'}</h3>
        {n.isLocked ? (
          <div className="encrypted-preview">
            <LockKeyhole size={27} />
            <small>Protected with your password</small>
          </div>
        ) : n.type === 'checklist' || n.type === 'daily' || n.type === 'weekly' ? (
          <div className="task-preview">
            {n.tasks.length ? (
              n.tasks.slice(0, 4).map((t) => (
                <div key={t.id} className={t.done || t.cancelled ? 'done' : ''}>
                  <span>{t.cancelled ? '×' : t.done ? '✓' : '□'}</span>
                  {t.text}
                </div>
              ))
            ) : (
              <em>One thing at a time. Add your first intention.</em>
            )}
          </div>
        ) : n.ink.length ? (
          <svg viewBox="0 0 600 260" className="ink-preview" aria-label="Handwriting preview">
            {n.ink.map((s) => (
              <path key={s.id} d={inkPath(s)} fill={s.color} opacity={s.opacity} />
            ))}
          </svg>
        ) : (
          <p className={!n.text ? 'placeholder' : ''}>
            {n.text || 'A little room for your next thought…'}
          </p>
        )}
      </button>
      {n.tags.length > 0 && (
        <div className="card-tags">
          {n.tags.slice(0, 3).map((t) => (
            <span key={t}>#{t}</span>
          ))}
        </div>
      )}
      <footer>
        {n.status === 'trash' ? (
          <>
            <span>
              {Math.max(0, Math.floor(((n.expiresAt || 0) - now) / 3600000))}h{' '}
              {Math.max(0, Math.floor(((n.expiresAt || 0) - now) / 60000) % 60)}m remaining
            </span>
            <button onClick={() => void run(() => window.aether.restore(n.id), 'Restored.')}>
              ↶ Restore
            </button>
          </>
        ) : (
          <>
            <span>
              {date(n.updatedAt)}
              {n.folder ? ' · ' + n.folder : ''}
            </span>
            <span>
              {n.type === 'checklist'
                ? `${n.tasks.filter((t) => t.done).length}/${n.tasks.length} complete`
                : n.encrypted
                  ? 'Encrypted'
                  : n.attachments.length
                    ? n.attachments.length + ' files'
                    : ''}
            </span>
          </>
        )}
      </footer>
      {menu === n.id && (
        <div className="popover">
          {n.status === 'trash' ? (
            <>
              <button onClick={() => void run(() => window.aether.restore(n.id), 'Restored.')}>
                <Undo2 size={15} />
                Restore note
              </button>
              <button
                className="danger-text"
                onClick={() => void run(() => window.aether.remove(n.id), 'Permanently removed.')}
              >
                <Trash2 size={15} />
                Permanently remove…
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  open(n);
                  setMenu(null);
                }}
              >
                <PencilLine size={15} />
                Edit note
              </button>
              {n.status === 'active' && (
                <button onClick={() => void run(() => window.aether.openNote(n.id))}>
                  <ArrowUpRight size={15} />
                  Float on desktop
                </button>
              )}
              <button
                onClick={() => {
                  patch(n.id, { favorite: !n.favorite });
                  setMenu(null);
                }}
              >
                <Star size={15} />
                {n.favorite ? 'Remove favorite' : 'Add favorite'}
              </button>
              <button onClick={() => void run(() => window.aether.duplicate(n.id), 'Duplicated.')}>
                <Copy size={15} />
                Duplicate
              </button>
              <button onClick={() => void archive(n)}>
                <Archive size={15} />
                {n.status === 'vault' ? 'Return to space' : 'Save to Vault'}
              </button>
              <button onClick={() => void remove(n)}>
                <Trash2 size={15} />
                Gravity Drop
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
  const commands = [
    ...navigation.map(([id, label, icon]) => ({
      label: 'Go to ' + label,
      icon,
      run: () => navigate(id),
    })),
    { label: 'New sticky note', icon: Plus, run: () => void createNote() },
    { label: 'New checklist', icon: CheckCheck, run: () => void createNote('checklist') },
    { label: 'Aether Ink sketchbook', icon: PencilLine, run: () => void createNote('sketch') },
    {
      label: 'Create backup',
      icon: Archive,
      run: () => void run(() => window.aether.backup(), 'Backup created.'),
    },
    { label: 'Settings', icon: Settings2, run: () => setModal('settings') },
  ];
  return (
    <MotionConfig reducedMotion={snapshot?.settings.motion === 'off' ? 'always' : 'user'}>
      {floatingId ? (
        <div className="floating-app">
          {editorView || (
            <div className="floating-message">
              <Logo />
              <h2>{snapshot ? 'This note is no longer on your desktop.' : 'Opening your note…'}</h2>
              {note?.isLocked && (
                <button className="button primary" onClick={() => open(note)}>
                  Unlock note
                </button>
              )}
              <button
                className="button"
                onClick={() => void run(() => window.aether.closeNote(floatingId))}
              >
                Close window
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="desktop-app">
          <aside className="sidebar">
            <div className="brand">
              <Logo />
              <div>
                <strong>Aether Desk</strong>
                <small>A little space for everything.</small>
              </div>
            </div>
            <button
              className="sidebar-search"
              onClick={() => {
                setModal('commands');
                setCommand('');
              }}
            >
              <Search size={16} />
              Find your thoughts<kbd>Ctrl K</kbd>
            </button>
            <div className="nav-label">YOUR WORKSPACE</div>
            <nav aria-label="Workspace">
              {navigation.map(([id, label, Icon]) => (
                <button
                  key={id}
                  className={'nav-item ' + (section === id ? 'active' : '')}
                  onClick={() => {
                    navigate(id);
                    setQuery('');
                    setSelected([]);
                    setFilter('all');
                    setMenu(null);
                  }}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                  <small>{count(id) || ''}</small>
                </button>
              ))}
            </nav>
            <div className="sidebar-note">
              <span>✳</span>
              <p>
                Big ideas.
                <br />
                <em>Small beginnings.</em>
              </p>
            </div>
            <div className="sidebar-bottom">
              <button className="nav-item" onClick={() => setModal('templates')}>
                <Sparkles size={18} />
                <span>Templates</span>
                <small>EXPLORE</small>
              </button>
              <button className="nav-item" onClick={() => setModal('settings')}>
                <Settings2 size={18} />
                <span>Settings & preferences</span>
              </button>
              <small className="local-status">
                <i />
                Local. Private. Yours.
              </small>
            </div>
          </aside>
          <main className="main">
            <div className="titlebar">
              <span>
                WORKSPACE <b>/</b> {navigation.find((n) => n[0] === section)?.[1]}
              </span>
              <small>
                AADITYA DEVADIGA <span>✳</span>
              </small>
            </div>
            <div className="page-content">
              <header className="page-heading">
                <div>
                  <div className="eyebrow">
                    {section === 'space'
                      ? new Date().toLocaleDateString(undefined, {
                          weekday: 'long',
                          month: 'long',
                          day: 'numeric',
                        })
                      : 'A PLACE FOR YOUR THOUGHTS'}
                  </div>
                  <h1>
                    {section === 'space' ? (
                      <>
                        Make room for <em>what matters.</em>
                      </>
                    ) : (
                      navigation.find((n) => n[0] === section)?.[1]
                    )}
                  </h1>
                  <p>
                    {section === 'space'
                      ? 'Catch an idea. Clear your mind. Make it your own.'
                      : section === 'vault'
                        ? 'A quieter home for things worth keeping. No expiration.'
                        : section === 'trash'
                          ? 'A soft landing. Restore a thought within exactly 24 hours.'
                          : section === 'clipboard'
                            ? 'Useful little things, ready when you need them.'
                            : 'The thoughts you want close.'}
                  </p>
                </div>
                <div className="create-group">
                  {section === 'clipboard' ? (
                    <button
                      className="button primary"
                      onClick={() =>
                        void run(async () => {
                          await window.aether.clips('capture');
                          return true;
                        }, 'Clipboard captured.')
                      }
                    >
                      <Plus size={17} />
                      Capture clipboard
                    </button>
                  ) : (
                    <>
                      <button className="button primary" onClick={() => void createNote()}>
                        <Plus size={17} />
                        New note
                      </button>
                      <button
                        aria-label="Choose note template"
                        className="create-chevron"
                        onClick={() => setModal('templates')}
                      >
                        <ChevronDown size={15} />
                      </button>
                    </>
                  )}
                </div>
              </header>
              <div className="workspace-toolbar">
                <div>
                  <strong>
                    {selected.length
                      ? `${selected.length} selected`
                      : section === 'clipboard'
                        ? 'Saved clips'
                        : 'Your collection'}
                  </strong>
                  <span className="count-pill">
                    {section === 'clipboard' ? snapshot?.clips.length || 0 : notes.length}
                  </span>
                  {selected.length > 0 && (
                    <>
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(async () => {
                            for (const id of selected) await window.aether.restore(id);
                            setSelected([]);
                            return true;
                          }, 'Notes restored.')
                        }
                      >
                        Restore to space
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(async () => {
                            for (const id of selected) await window.aether.vault(id);
                            setSelected([]);
                            return true;
                          }, 'Saved to Vault.')
                        }
                      >
                        Vault
                      </button>
                      <button className="text-button" onClick={() => setSelected([])}>
                        Clear
                      </button>
                    </>
                  )}
                </div>
                <div>
                  <label className="search-field">
                    <Search size={15} />
                    <input
                      aria-label="Search notes"
                      placeholder="Search anything…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Sort notes"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="updated">Last edited</option>
                    <option value="created">Newest created</option>
                    <option value="title">Title A–Z</option>
                  </select>
                </div>
              </div>
              {section !== 'clipboard' && (
                <div className="view-row">
                  <div className="view-switch">
                    {[
                      ['grid', 'Gallery', LayoutGrid],
                      ['list', 'List', List],
                      ['corkboard', 'Corkboard', StickyNote],
                      ['kanban', 'By type', CheckCheck],
                      ['canvas', 'Canvas', PencilLine],
                    ].map(([id, label, Icon]: any) => (
                      <button
                        key={id}
                        aria-label={label + ' view'}
                        className={view === id ? 'active' : ''}
                        onClick={() => setView(id)}
                      >
                        <Icon size={14} />
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Filter note type"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="all">All note types</option>
                    {NOTE_TYPES.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {!snapshot ? (
                <div className="empty-state">
                  <Logo />
                  <h2>Making a little room…</h2>
                </div>
              ) : section === 'clipboard' ? (
                <>
                  <div className="privacy-strip">
                    <ShieldCheck size={15} />
                    {snapshot.settings.clipboardMonitoring && !snapshot.settings.privacyMode
                      ? 'Clipboard monitoring is enabled.'
                      : 'Clipboard monitoring is paused.'}
                    <button
                      onClick={() =>
                        saveSettings({
                          clipboardMonitoring: !snapshot.settings.clipboardMonitoring,
                        })
                      }
                    >
                      {snapshot.settings.clipboardMonitoring ? 'Pause' : 'Enable monitoring'}
                    </button>
                    <button
                      onClick={() => {
                        if (confirm('Clear all saved clipboard history, including favorites?'))
                          void run(
                            () => window.aether.clips('clear-all'),
                            'Clipboard history cleared.',
                          );
                      }}
                    >
                      Clear history
                    </button>
                  </div>
                  <div className="clip-grid">
                    {snapshot.clips
                      .filter((c) => c.text.toLowerCase().includes(query.toLowerCase()))
                      .map((c) => (
                        <article className="clip-card" key={c.id}>
                          <header>
                            <span>
                              <Clipboard size={14} />
                              {c.category === 'link' ? 'LINK' : 'TEXT CLIPPING'}
                            </span>
                            <IconButton
                              label="Favorite clip"
                              onClick={() => void run(() => window.aether.clips('favorite', c.id))}
                            >
                              <Star size={15} fill={c.favorite ? 'currentColor' : 'none'} />
                            </IconButton>
                          </header>
                          <p>{c.text}</p>
                          <footer>
                            <small>{date(c.createdAt)}</small>
                            <IconButton
                              label="Copy clip"
                              onClick={() =>
                                void run(() => window.aether.copy(c.text, c.html), 'Copied.')
                              }
                            >
                              <Copy size={15} />
                            </IconButton>
                            <IconButton
                              label="Create note from clip"
                              onClick={() =>
                                void run(
                                  () =>
                                    window.aether.create('clipboard', {
                                      title: c.text.split('\n')[0].slice(0, 60),
                                      text: c.text,
                                      html: c.html || '<p>' + escapeHTML(c.text) + '</p>',
                                    }),
                                  'Created note.',
                                )
                              }
                            >
                              <StickyNote size={15} />
                            </IconButton>
                            <IconButton
                              label="Delete clip"
                              onClick={() => void run(() => window.aether.clips('delete', c.id))}
                            >
                              <Trash2 size={15} />
                            </IconButton>
                          </footer>
                        </article>
                      ))}
                  </div>
                  {!snapshot.clips.length && (
                    <Empty
                      title="Keep something useful."
                      detail="Capture your current clipboard or opt into history monitoring."
                      action="Capture clipboard"
                      onAction={() => void run(() => window.aether.clips('capture'))}
                    />
                  )}
                </>
              ) : !notes.length ? (
                <Empty
                  title={
                    query
                      ? 'No thoughts found here.'
                      : section === 'trash'
                        ? 'A clean landing.'
                        : section === 'vault'
                          ? 'For the things worth keeping.'
                          : 'Every good idea starts somewhere.'
                  }
                  detail={
                    section === 'trash'
                      ? 'Notes you drop wait here for 24 hours before permanent removal.'
                      : 'Write a thought, make a list, or follow a line of ink.'
                  }
                  action={query ? 'Clear search' : 'Create your first note'}
                  onAction={() => (query ? setQuery('') : void createNote())}
                />
              ) : view === 'kanban' ? (
                <div className="kanban-board">
                  {[
                    [
                      'Thoughts',
                      notes.filter(
                        (n) =>
                          !['checklist', 'daily', 'weekly', 'handwriting', 'sketch'].includes(
                            n.type,
                          ),
                      ),
                    ],
                    [
                      'One step at a time',
                      notes.filter((n) => ['checklist', 'daily', 'weekly'].includes(n.type)),
                    ],
                    [
                      'Lines of possibility',
                      notes.filter((n) => ['handwriting', 'sketch'].includes(n.type)),
                    ],
                  ].map(([label, list]: any) => (
                    <section key={label}>
                      <h3>
                        {label} <small>{list.length}</small>
                      </h3>
                      {list.map(card)}
                    </section>
                  ))}
                </div>
              ) : view === 'canvas' ? (
                <div className="canvas-scroll">
                  <div className="note-canvas">
                    {notes.map((n, i) => (
                      <motion.div
                        key={n.id}
                        className="canvas-note"
                        drag={!n.locked}
                        dragMomentum={false}
                        initial={false}
                        style={{ left: Math.max(0, n.x), top: Math.max(0, n.y) }}
                        onDragEnd={(_, info) =>
                          patch(n.id, {
                            x: Math.max(0, n.x + info.offset.x),
                            y: Math.max(0, n.y + info.offset.y),
                          })
                        }
                      >
                        {card(n, i)}
                      </motion.div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={'notes-collection ' + view}>{notes.map(card)}</div>
              )}
              <footer className="workspace-footer">
                <span>
                  <i />
                  Everything has a place.
                </span>
                <span>AETHER DESK ✳ WRITE IT. SWIPE IT. KEEP IT. LET IT FALL.</span>
              </footer>
            </div>
          </main>
        </div>
      )}
      <AnimatePresence>
        {note && editorId && !floatingId && (
          <Modal
            title="A thought, taking shape."
            wide
            onClose={() =>
              void drain()
                .then(() => setEditorId(null))
                .catch((e) => notify(String(e), true))
            }
          >
            <div className="workspace-editor">{editorView}</div>
          </Modal>
        )}
        {modal === 'templates' && (
          <Modal title="A small beginning." onClose={() => setModal('')} wide>
            <p className="dialog-intro">A little structure leaves more room for ideas.</p>
            {snapshot?.notes.some((n) => n.status === 'vault' && n.folder === 'Templates') && (
              <>
                <h3 className="custom-templates-title">Your paper, your way.</h3>
                <div className="custom-templates">
                  {snapshot.notes
                    .filter((n) => n.status === 'vault' && n.folder === 'Templates')
                    .map((n) => (
                      <button
                        key={n.id}
                        className="button"
                        onClick={() =>
                          void run(async () => {
                            const copy = await window.aether.duplicate(n.id);
                            return window.aether.update(copy.id, {
                              folder: '',
                              tags: copy.tags.filter((t) => t !== 'template'),
                            });
                          }).then((n) => {
                            if (n) {
                              setModal('');
                              setEditorId(n.id);
                              navigate('space');
                            }
                          })
                        }
                      >
                        {n.title}
                      </button>
                    ))}
                </div>
              </>
            )}
            <div className="template-grid">
              {NOTE_TYPES.map((t, i) => (
                <button key={t.id} onClick={() => void createNote(t.id)}>
                  <span style={{ background: COLORS[i % COLORS.length] }}>
                    {t.symbol}
                    <i />
                    <i />
                    <i />
                  </span>
                  <strong>{t.label}</strong>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          </Modal>
        )}
        {modal === 'commands' && (
          <Modal title="Find your next thought." onClose={() => setModal('')}>
            <label className="command-search">
              <Search size={18} />
              <input
                aria-label="Search commands"
                placeholder="Search notes or type a command…"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
            </label>
            <div className="command-results">
              {command &&
                snapshot?.notes
                  .filter(
                    (n) =>
                      n.status !== 'trash' &&
                      !n.isLocked &&
                      [n.title, textOf(n)].join(' ').toLowerCase().includes(command.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((n) => (
                    <button
                      key={n.id}
                      onClick={() => {
                        open(n);
                        setModal('');
                      }}
                    >
                      <StickyNote size={16} />
                      {n.title}
                    </button>
                  ))}
              {commands
                .filter((c) => c.label.toLowerCase().includes(command.toLowerCase()))
                .map((c) => (
                  <button
                    key={c.label}
                    onClick={() => {
                      setModal('');
                      c.run();
                    }}
                  >
                    <c.icon size={16} />
                    {c.label}
                  </button>
                ))}
            </div>
            <div className="command-footer">
              <Command size={13} />A little shortcut to everywhere.<kbd>Esc</kbd>
            </div>
          </Modal>
        )}
        {modal === 'password' && protectedId && (
          <Modal
            title={
              snapshot?.notes.find((n) => n.id === protectedId)?.isLocked
                ? 'Unlock your note.'
                : 'A little extra privacy.'
            }
            onClose={() => {
              const n = snapshot?.notes.find((n) => n.id === protectedId);
              if (n?.type === 'secret' && !n.encrypted) patch(n.id, { type: 'classic' });
              setModal('');
              setPassword('');
            }}
          >
            <p className="dialog-intro">
              AES-256-GCM protects this note, ink, history and managed attachments. Keep your
              password safe; it cannot be recovered. Position and appearance stay visible. Existing
              backups are separate copies.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                void drain()
                  .then(() => {
                    const n = snapshotRef.current?.notes.find((n) => n.id === protectedId);
                    return n?.isLocked
                      ? window.aether.unlock(protectedId, password)
                      : window.aether.protect(protectedId, password);
                  })
                  .then(async (n) => {
                    await reload();
                    setEditorId(n.id);
                    setModal('');
                    setPassword('');
                    notify(n.isLocked ? 'Note protected.' : 'Note is ready to edit.');
                  })
                  .catch((e) => notify(String(e), true))
                  .finally(() => setBusy(false));
              }}
            >
              <input
                className="password-input"
                aria-label="Note password"
                type="password"
                autoComplete="off"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button className="button primary" disabled={password.length < 8 || busy}>
                {busy
                  ? 'Working…'
                  : snapshot?.notes.find((n) => n.id === protectedId)?.isLocked
                    ? 'Unlock note'
                    : 'Encrypt note'}
              </button>
            </form>
          </Modal>
        )}
        {modal === 'history' && (
          <Modal title="Every version has a story." onClose={() => setModal('')}>
            <div className="revision-list">
              {history.map((r) => (
                <div key={r.id}>
                  <History size={17} />
                  <span>
                    <strong>
                      {r.note.title || 'Untitled'} · v{r.note.revision}
                    </strong>
                    <small>{new Date(r.createdAt).toLocaleString()}</small>
                    <p>{r.note.text.slice(0, 120)}</p>
                  </span>
                  <button
                    className="button"
                    onClick={() => {
                      if (confirm('Restore this version? Current content remains in history.'))
                        void run(
                          () => window.aether.restoreRevision(r.noteId, r.id),
                          'Version restored.',
                        ).then(() => setModal(''));
                    }}
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </Modal>
        )}
        {modal === 'settings' && snapshot && (
          <Modal title="Make yourself at home." onClose={() => setModal('')} wide>
            <SettingsPanel
              settings={snapshot.settings}
              save={saveSettings}
              run={run}
              notes={snapshot.notes}
              storage={snapshot.storagePath}
            />
          </Modal>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {falling && snapshot?.settings.deleteEffect !== 'gravity' && (
          <motion.div
            className={'falling-note effect-' + snapshot?.settings.deleteEffect}
            style={{ background: falling.color }}
            initial={{ y: 0, x: 0, rotate: 0, scale: 1, opacity: 1 }}
            animate={{
              y: [0, -15, 100, innerHeight * 0.8],
              x: [0, 10, -10, -100],
              rotate: [0, -6, 15, 58],
              scale: [1, 1, 0.85, 0.08],
              opacity: [1, 1, 1, 0],
              borderRadius: ['5px', '5px 45px 5px 5px', '35px', '12px'],
            }}
            transition={{
              duration: snapshot?.settings.motion === 'cinematic' ? 1.25 : 0.85,
              times: [0, 0.15, 0.5, 1],
              ease: 'easeIn',
            }}
            onAnimationComplete={() => setFalling(null)}
          >
            <span className="adhesive" />
            <strong>{falling.title}</strong>
            <p>{falling.text.slice(0, 180)}</p>
          </motion.div>
        )}
      </AnimatePresence>
      {falling && snapshot?.settings.deleteEffect === 'gravity' && (
        <FallingPaper
          note={falling}
          cinematic={snapshot?.settings.motion === 'cinematic'}
          onComplete={() => setFalling(null)}
        />
      )}
      {falling && (
        <div className="gravity-bin">
          <Trash2 size={48} />
          <span>THE DROP ZONE</span>
        </div>
      )}
      {toast && (
        <div className={'toast ' + (toast.error ? 'error' : '')} role="status">
          {toast.error ? <ShieldCheck size={17} /> : <Check size={17} />}
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              {toast.actionLabel || 'Undo'}
            </button>
          )}
          <IconButton label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={14} />
          </IconButton>
        </div>
      )}
    </MotionConfig>
  );
}
function Empty({
  title,
  detail,
  action,
  onAction,
}: {
  title: string;
  detail: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <div className="empty-art">
        <span />
        <span />
        <span>
          <StickyNote size={38} strokeWidth={1} />
        </span>
        <i>✳</i>
      </div>
      <h2>{title}</h2>
      <p>{detail}</p>
      <button className="button primary" onClick={onAction}>
        <Plus size={16} />
        {action}
      </button>
    </div>
  );
}
function SettingsPanel({
  settings: s,
  save,
  run,
  notes,
  storage,
}: {
  settings: Settings;
  save: (p: Partial<Settings>) => void;
  run: <T>(f: () => Promise<T>, m?: string) => Promise<T | undefined>;
  notes: Note[];
  storage: string;
}) {
  const [tab, setTab] = useState('appearance');
  const toggle = (title: string, detail: string, key: keyof Settings) => (
    <div className="settings-row">
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      <button
        role="switch"
        aria-label={title}
        aria-checked={!!s[key]}
        className={'toggle ' + (s[key] ? 'on' : '')}
        onClick={() => save({ [key]: !s[key] })}
      >
        <span />
      </button>
    </div>
  );
  return (
    <div className="settings-layout">
      <nav>
        {['appearance', 'workspace', 'privacy', 'data', 'shortcuts'].map((t) => (
          <button className={tab === t ? 'active' : ''} key={t} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <section>
        {tab === 'appearance' ? (
          <>
            <h3>Your kind of atmosphere.</h3>
            <p className="dialog-intro">A quieter desk for a clearer mind.</p>
            <div className="theme-options">
              {[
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
              ].map((theme) => (
                <button
                  className={s.theme === theme ? 'active' : ''}
                  key={theme}
                  onClick={() => save({ theme })}
                >
                  <i className={'theme-preview ' + theme} />
                  {theme}
                </button>
              ))}
            </div>
            <label className="setting-label">
              Motion
              <select
                aria-label="Animation intensity"
                value={s.motion}
                onChange={(e) => save({ motion: e.target.value as Settings['motion'] })}
              >
                {['off', 'minimal', 'balanced', 'cinematic'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="setting-label">
              Deletion effect
              <select
                value={s.deleteEffect}
                onChange={(e) => save({ deleteEffect: e.target.value })}
              >
                {[
                  'gravity',
                  'crumple',
                  'shred',
                  'origami',
                  'airplane',
                  'dissolve',
                  'pixel',
                  'wind',
                  'burn',
                ].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="setting-label">
              Reading size
              <input
                aria-label="Font size"
                type="range"
                min="10"
                max="28"
                value={s.fontSize}
                onChange={(e) => save({ fontSize: +e.target.value })}
              />
              {s.fontSize}px
            </label>
          </>
        ) : tab === 'workspace' ? (
          <>
            <h3>A desk that fits your day.</h3>
            {toggle(
              'Launch at sign-in',
              'Have your notes ready when your day begins.',
              'launchAtLogin',
            )}
            {toggle(
              'Keep running in tray',
              'Closing Aether Space keeps background cleanup available.',
              'minimizeToTray',
            )}
            <label className="setting-label">
              Triple-click interval
              <input
                aria-label="Triple click interval"
                type="number"
                min="200"
                max="3000"
                step="50"
                value={s.tripleClickMs}
                onChange={(e) => save({ tripleClickMs: +e.target.value })}
              />{' '}
              ms
            </label>
            <label className="setting-label">
              Save to Vault
              <select
                value={s.vaultBehavior}
                onChange={(e) => save({ vaultBehavior: e.target.value as 'move' | 'copy' })}
              >
                <option value="move">Move note</option>
                <option value="copy">Keep original and copy</option>
              </select>
            </label>
            <p className="privacy-card">
              The Drop Zone expires notes exactly 24 hours after deletion. If the app is closed,
              overdue cleanup runs at next launch.
            </p>
            <button
              className="button"
              onClick={() => void run(() => window.aether.windowAction('hide-all'))}
            >
              Show / hide floating notes
            </button>
            <button
              className="button"
              onClick={() => void run(() => window.aether.windowAction('restore-all'))}
            >
              Restore all floating notes
            </button>
          </>
        ) : tab === 'privacy' ? (
          <>
            <h3>Your thoughts stay yours.</h3>
            {toggle(
              'Clipboard history',
              'Explicitly opt in to monitoring. Sensitive-content detection is imperfect.',
              'clipboardMonitoring',
            )}
            {toggle(
              'Privacy mode',
              'Pauses monitoring and stops copies being retained in the library.',
              'privacyMode',
            )}
            <p className="privacy-card">
              No telemetry or cloud services. Normal notes and clipboard history are readable to
              anyone with access to this Windows account. Password-protect individual notes when
              needed. File deletion does not guarantee forensic erasure.
            </p>
            <button
              className="button"
              onClick={() =>
                void run(
                  () => window.aether.windowAction('pair-extension'),
                  'Pairing dialog opened.',
                )
              }
            >
              Pair Chrome extension…
            </button>
            <button
              className="button"
              onClick={() => {
                if (confirm('Clear all clipboard history including favorites?'))
                  void run(() => window.aether.clips('clear-all'), 'History cleared.');
              }}
            >
              Clear clipboard history
            </button>
          </>
        ) : tab === 'data' ? (
          <>
            <h3>Everything, in your hands.</h3>
            {toggle(
              'Daily local backups',
              'A backup is attempted while running; keep the app open.',
              'autoBackup',
            )}
            <label className="setting-label">
              Backups to keep
              <input
                aria-label="Backup retention"
                type="number"
                min="1"
                max="100"
                value={s.backupRetention}
                onChange={(e) => save({ backupRetention: +e.target.value })}
              />
            </label>
            <div className="data-actions">
              <button onClick={() => void run(() => window.aether.backup(), 'Backup created.')}>
                ↓ Create backup
              </button>
              <button
                onClick={() => void run(() => window.aether.restoreBackup(), 'Backup restored.')}
              >
                ↶ Restore backup…
              </button>
              <button
                onClick={() => void run(() => window.aether.importNotes(), 'Import complete.')}
              >
                ↑ Import Aether JSON…
              </button>
              {['json', 'md', 'txt', 'pdf', 'png', 'zip'].map((f) => (
                <button
                  key={f}
                  onClick={() =>
                    void run(
                      () =>
                        window.aether.exportNotes(
                          f,
                          notes.filter((n) => n.status !== 'trash').map((n) => n.id),
                        ),
                      'Export complete.',
                    )
                  }
                >
                  ↓ Export {f.toUpperCase()}…
                </button>
              ))}
            </div>
            <p className="storage-location">
              WORKSPACE LOCATION
              <br />
              <code>{storage}</code>
            </p>
            <p className="dialog-intro">
              Backups include managed attachments and encrypted envelopes. Restoring removes already
              expired trash. Old backups made before encryption can still contain the earlier plain
              text.
            </p>
          </>
        ) : (
          <>
            <h3>Little shortcuts, everywhere.</h3>
            <p className="dialog-intro">
              Changes register immediately. Windows reports shortcut collisions.
            </p>
            {Object.entries(s.shortcuts).map(([key, value]) => (
              <label className="setting-label" key={key}>
                {key}
                <input
                  aria-label={'Shortcut ' + key}
                  defaultValue={value}
                  onBlur={(e) => {
                    if (value !== e.target.value)
                      save({ shortcuts: { ...s.shortcuts, [key]: e.target.value } });
                  }}
                />
              </label>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
const escapeHTML = (t: string) =>
  t
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>');
