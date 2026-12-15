import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import DOMPurify from 'dompurify';
import { Pin, PencilLine, MoreHorizontal } from 'lucide-react';
import { COLORS, MATERIALS, NOTE_TYPES, type Note } from '../../../../packages/shared/types';
import { createTripleClickDetector, type GestureResult } from '../../../../packages/gestures';
import InkCanvas from './InkCanvas';
import { readableInk } from '../../../../packages/ui/color';
import './editor.css';
export interface NoteEditorProps {
  note: Note;
  onChange: (p: Partial<Note>) => void;
  onDelete: () => void;
  onClose?: () => void;
  onDuplicate?: () => void;
  onVault?: () => void;
  onFloat?: () => void;
  floating?: boolean;
}
const safe = (html: string) =>
  DOMPurify.sanitize(html, {
    ADD_ATTR: ['data-type', 'data-checked'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
  });
export default function NoteEditor({
  note,
  onChange: save,
  onDelete,
  onClose,
  onDuplicate,
  onVault,
  onFloat,
  floating,
}: NoteEditorProps) {
  const undo = useRef<Partial<Note>[]>([]),
    redo = useRef<Partial<Note>[]>([]);
  const onChange = (p: Partial<Note>) => {
    undo.current.push(Object.fromEntries(Object.keys(p).map((k) => [k, (note as any)[k]])));
    if (undo.current.length > 100) undo.current.shift();
    redo.current = [];
    save(p);
  };
  const [ink, setInk] = useState(['handwriting', 'sketch'].includes(note.type)),
    [menu, setMenu] = useState(false),
    [formatting, setFormatting] = useState(!floating),
    [appearance, setAppearance] = useState(false),
    [task, setTask] = useState(''),
    [message, setMessage] = useState(''),
    [flip, setFlip] = useState(false),
    [preview, setPreview] = useState(false),
    [, redraw] = useState(0),
    [now, setNow] = useState(Date.now()),
    [find, setFind] = useState(''),
    [replacement, setReplacement] = useState('');
  const callbacks = useRef(onChange);
  callbacks.current = onChange;
  const triple = useRef(createTripleClickDetector()),
    settingsPanel = useRef<HTMLDivElement>(null),
    settingsButton = useRef<HTMLButtonElement>(null),
    body = useRef<HTMLDivElement>(null),
    drag = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null),
    lastDrag = useRef(0);
  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({ allowBase64: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyleKit,
      Highlight,
    ],
    content: safe(note.html || '<p></p>'),
    immediatelyRender: false,
    editorProps: {
      attributes: { class: 'ad-prose', 'aria-label': 'Note content' },
      transformPastedHTML: safe,
    },
    onSelectionUpdate: () => redraw((v) => v + 1),
    onUpdate: ({ editor }) =>
      callbacks.current({ html: safe(editor.getHTML()), text: editor.getText() }),
  });
  useEffect(() => {
    if (editor && !editor.isFocused && safe(note.html || '<p></p>') !== editor.getHTML())
      editor.commands.setContent(safe(note.html || '<p></p>'), { emitUpdate: false });
  }, [editor, note.id, note.html]);
  useEffect(() => {
    editor?.setEditable(!ink);
  }, [editor, ink]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        settingsButton.current?.focus();
      }
    };
    const outside = (e: PointerEvent) => {
      if (
        !settingsPanel.current?.contains(e.target as Node) &&
        !settingsButton.current?.contains(e.target as Node) &&
        !(e.target as HTMLElement).closest('.ad-find')
      )
        setMenu(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [menu]);
  useEffect(() => {
    const stop = window.aether.onCommand((c) => {
      if (c === 'ink') setInk((v) => !v);
    });
    window.aether
      .snapshot()
      .then((s) => {
        triple.current = createTripleClickDetector(s.settings.tripleClickMs);
      })
      .catch((e) => setMessage(String(e)));
    return stop;
  }, []);
  useEffect(() => {
    if (note.type !== 'countdown') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [note.type]);
  const action = (fn: () => void | Promise<unknown>) => {
    try {
      Promise.resolve(fn()).catch((e) => setMessage(String(e)));
    } catch (e) {
      setMessage(String(e));
    }
  };
  const updateTask = (id: string, p: Record<string, unknown>) =>
    onChange({ tasks: note.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  const isTask = ['checklist', 'daily', 'weekly', 'kanban', 'reminder'].includes(note.type),
    isRaw = ['code', 'markdown', 'calculation', 'flashcard', 'countdown'].includes(note.type);
  const copy = async (cut = false) => {
    const selection = editor?.state.selection,
      selected =
        editor && selection && !selection.empty
          ? editor.state.doc.textBetween(selection.from, selection.to, '\n')
          : null;
    const text =
      selected ??
      (isTask
        ? note.tasks.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.text}`).join('\n')
        : note.text);
    if (await window.aether.copy(text, selected ? undefined : note.html)) {
      if (cut) {
        if (selected) editor?.chain().focus().deleteSelection().run();
        else if (isTask) onChange({ tasks: [] });
        else if (isRaw) onChange({ text: '' });
        else editor?.commands.clearContent();
      }
      setMessage(cut ? 'Cut to clipboard · Ctrl+Z to undo' : 'Copied to clipboard');
    }
  };
  const paste = async () => {
    const data = await window.aether.readClipboard();
    if (isRaw) onChange({ text: note.text + data.text });
    else if (isTask)
      onChange({
        tasks: [
          ...note.tasks,
          ...data.text
            .split('\n')
            .filter(Boolean)
            .map((text) => ({ id: crypto.randomUUID(), text, done: false })),
        ],
      });
    else
      editor
        ?.chain()
        .focus()
        .insertContent(
          data.html
            ? safe(data.html)
            : data.text.split('\n').map((text) => ({
                type: 'paragraph',
                content: text ? [{ type: 'text', text }] : [],
              })),
        )
        .run();
    setMessage('Pasted from clipboard');
  };
  const gesture = (r: GestureResult) => {
    if (!isTask) {
      setMessage('Task gestures work on checklist and planner items.');
      return;
    }
    const rows = body.current?.querySelectorAll<HTMLElement>('[data-task-id]'),
      y = (body.current?.getBoundingClientRect().top || 0) + r.bounds.y + r.bounds.height / 2;
    let nearest: HTMLElement | undefined,
      best = 50;
    rows?.forEach((row) => {
      const rect = row.getBoundingClientRect(),
        d = Math.abs(rect.top + rect.height / 2 - y);
      if (d < best) {
        best = d;
        nearest = row;
      }
    });
    if (nearest) {
      updateTask(
        nearest.dataset.taskId!,
        r.name === 'cross' ? { cancelled: true, done: false } : { done: true, cancelled: false },
      );
      setMessage('Gesture applied. Use checkbox or restore to undo.');
    } else setMessage('Draw a gesture over a task row.');
  };
  const tool = (
    label: string,
    text: React.ReactNode,
    fn: () => void | Promise<unknown>,
    disabled = false,
  ) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        action(fn);
        if (
          [
            'Copy note',
            'Cut selection or note',
            'Paste',
            'Duplicate note',
            'Save to Vault',
            'Delete note',
            'Float on desktop',
            'Attach file',
            'Collapse note',
            'Minimize note',
          ].includes(label)
        )
          setMenu(false);
      }}
    >
      {text}
    </button>
  );
  let data: { front?: string; back?: string; deadline?: string; caption?: string } = {};
  try {
    const parsed: unknown = JSON.parse(note.text || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const key of ['front', 'back', 'deadline', 'caption'] as const) {
        const value = (parsed as Record<string, unknown>)[key];
        if (typeof value === 'string') data[key] = value;
      }
    }
  } catch {
    /* Existing plain content remains stored. */
  }
  const remaining = Math.max(0, new Date(data.deadline || '').getTime() - now) || 0;
  return (
    <article
      className={'ad-note' + (ink ? ' ink-active' : '')}
      data-material={note.material}
      style={
        {
          '--note-color': note.color,
          '--ink': readableInk(note.color, note.material, true),
          transform: `rotate(${note.rotation}deg)`,
        } as React.CSSProperties
      }
    >
      <header
        className="ad-note-header"
        title="Drag grip to move · triple-click grip to Gravity Drop"
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('input,button,select')) return;
          drag.current = { sx: e.screenX, sy: e.screenY, x: note.x, y: note.y, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.screenX - d.sx,
            dy = e.screenY - d.sy;
          if (Math.hypot(dx, dy) > 5) {
            d.moved = true;
            triple.current.reset();
          }
          if (d.moved && !note.locked && Date.now() - lastDrag.current > 25) {
            lastDrag.current = Date.now();
            onChange({ x: d.x + dx, y: d.y + dy });
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved && triple.current.click(e.timeStamp, e.screenX, e.screenY)) onDelete();
        }}
        onPointerCancel={() => {
          drag.current = null;
          triple.current.reset();
        }}
      >
        <span className="ad-grip" data-testid="note-grip">
          ⠿
        </span>
        <input
          aria-label="Note title"
          maxLength={500}
          value={note.title}
          placeholder="Untitled note"
          onChange={(e) => onChange({ title: e.target.value })}
        />
        <button
          type="button"
          title={note.pinned ? 'Unpin note' : 'Pin note'}
          aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
          aria-pressed={note.pinned}
          onClick={() => onChange({ pinned: !note.pinned })}
        >
          <Pin size={16} fill={note.pinned ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          title={ink ? 'Switch to typing' : 'Draw with Aether Ink'}
          aria-label="Toggle Aether Ink"
          aria-pressed={ink}
          onClick={() => {
            setInk(!ink);
            setMenu(false);
          }}
        >
          <PencilLine size={17} />
        </button>
        <button
          ref={settingsButton}
          type="button"
          title="Note settings"
          aria-label="Note settings"
          aria-expanded={menu}
          aria-controls={'note-settings-' + note.id}
          onClick={() => setMenu(!menu)}
        >
          <MoreHorizontal size={18} />
        </button>
        {onClose && tool('Close note', '×', onClose)}
      </header>
      {menu && (
        <div
          ref={settingsPanel}
          id={'note-settings-' + note.id}
          className="ad-note-settings"
          role="region"
          aria-label="Sticky note settings"
        >
          <div className="ad-settings-heading">
            <strong>Sticky note settings</strong>
            <button
              aria-label="Close note settings"
              onClick={() => {
                setMenu(false);
                settingsButton.current?.focus();
              }}
            >
              ×
            </button>
          </div>
          <div className="ad-settings-actions">
            {tool(
              note.locked ? 'Unlock position' : 'Lock position',
              note.locked ? 'Unlock position' : 'Lock position',
              () => onChange({ locked: !note.locked }),
            )}
            {tool('Paper appearance', 'Color & paper', () => setAppearance(!appearance))}
            {tool('Formatting tools', formatting ? 'Hide formatting' : 'Text formatting', () => {
              setFormatting(!formatting);
              setMenu(false);
            })}
            {onFloat && !floating && tool('Float on desktop', 'Float on desktop', onFloat)}
            {floating &&
              tool('Collapse note', 'Collapse / expand', () =>
                window.aether.windowAction('collapse', note.id),
              )}
            {floating &&
              tool('Minimize note', 'Minimize', () =>
                window.aether.windowAction('minimize', note.id),
              )}
            {tool('Attach file', 'Attach file', () => window.aether.attach(note.id))}
          </div>
          {appearance && (
            <div className="ad-appearance">
              <div className="ad-colors">
                {COLORS.map((c) => (
                  <button
                    aria-label={'Paper color ' + c}
                    key={c}
                    style={{ background: c }}
                    onClick={() => onChange({ color: c })}
                  />
                ))}
                <input
                  aria-label="Custom paper color"
                  type="color"
                  value={note.color}
                  onChange={(e) => onChange({ color: e.target.value })}
                />
              </div>
              {floating && (
                <>
                  <button
                    onClick={() =>
                      action(() => window.aether.windowAction('next-monitor', note.id))
                    }
                  >
                    Move to next monitor
                  </button>
                  <button
                    onClick={() => action(() => window.aether.windowAction('focus', note.id))}
                  >
                    Focus Bubble
                  </button>
                </>
              )}
              <label>
                Material
                <select
                  value={note.material}
                  onChange={(e) => onChange({ material: e.target.value })}
                >
                  {MATERIALS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Opacity
                <input
                  aria-label="Note opacity"
                  type="range"
                  min=".3"
                  max="1"
                  step=".05"
                  value={note.opacity}
                  onChange={(e) => onChange({ opacity: +e.target.value })}
                />
              </label>
              <label>
                Rotation
                <input
                  aria-label="Note rotation"
                  type="range"
                  min="-10"
                  max="10"
                  value={note.rotation}
                  onChange={(e) => onChange({ rotation: +e.target.value })}
                />
              </label>
            </div>
          )}
          <div className="ad-modebar">
            <select
              aria-label="Note template"
              value={note.type}
              onChange={(e) => onChange({ type: e.target.value as Note['type'] })}
            >
              {NOTE_TYPES.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <span />
            {tool('Copy note', '⧉', copy)}
            {tool('Cut selection or note', '✂', () => copy(true))}
            {tool('Paste', '▤', paste)}
            {onDuplicate && tool('Duplicate note', '＋⧉', onDuplicate)}
            {onVault && tool('Save to Vault', '♧', onVault)}
            {tool('Delete note', '⌫', onDelete)}
          </div>
        </div>
      )}
      {!isTask && !isRaw && !ink && formatting && (
        <div
          className={
            'ad-rich-toolbar ' + (editor && !editor.state.selection.empty ? 'context-active' : '')
          }
        >
          {tool('Bold', <b>B</b>, () => {
            editor?.chain().focus().toggleBold().run();
          })}
          {tool('Italic', <i>I</i>, () => {
            editor?.chain().focus().toggleItalic().run();
          })}
          {tool('Underline', <u>U</u>, () => {
            editor?.chain().focus().toggleUnderline().run();
          })}
          {tool('Strike through', <s>S</s>, () => {
            editor?.chain().focus().toggleStrike().run();
          })}
          {tool('Heading', 'H₂', () => {
            editor?.chain().focus().toggleHeading({ level: 2 }).run();
          })}
          {tool('Bulleted list', '•≡', () => {
            editor?.chain().focus().toggleBulletList().run();
          })}
          {tool('Numbered list', '1.', () => {
            editor?.chain().focus().toggleOrderedList().run();
          })}
          {tool('Code block', '</>', () => {
            editor?.chain().focus().toggleCodeBlock().run();
          })}
          {tool('Table', '⊞', () => {
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
          })}
          {tool('Highlight', '▰', () => {
            editor?.chain().focus().toggleHighlight().run();
          })}
          {tool('Center text', '☰', () => {
            editor?.chain().focus().setTextAlign('center').run();
          })}
          {tool('Undo', '↶', () => {
            editor?.chain().focus().undo().run();
          })}
          {tool('Redo', '↷', () => {
            editor?.chain().focus().redo().run();
          })}
        </div>
      )}
      <div className="ad-note-body" ref={body}>
        <div className="ad-note-content" inert={ink}>
          {isTask ? (
            <section className="ad-checklist">
              <div className="ad-task-summary">
                <span>ONE THING AT A TIME</span>
                <span>
                  {note.tasks.filter((t) => t.done).length} / {note.tasks.length}
                </span>
              </div>
              <progress
                aria-label="Task completion"
                value={note.tasks.filter((t) => t.done).length}
                max={note.tasks.length || 1}
              />
              {note.tasks.map((t, i) => (
                <div
                  className={
                    'ad-task ' + (t.done ? 'done ' : '') + (t.cancelled ? 'cancelled' : '')
                  }
                  key={t.id}
                  data-task-id={t.id}
                >
                  <input
                    aria-label={'Complete ' + t.text}
                    type="checkbox"
                    checked={t.done}
                    onChange={(e) => updateTask(t.id, { done: e.target.checked, cancelled: false })}
                  />
                  <div>
                    <input
                      aria-label="Task text"
                      value={t.text}
                      onChange={(e) => updateTask(t.id, { text: e.target.value })}
                    />
                    <div className="ad-task-meta">
                      <input
                        type="date"
                        aria-label={'Due date ' + t.text}
                        value={t.due?.slice(0, 10) || ''}
                        onChange={(e) => updateTask(t.id, { due: e.target.value })}
                      />
                      <select
                        aria-label={'Priority ' + t.text}
                        value={t.priority || 'normal'}
                        onChange={(e) => updateTask(t.id, { priority: e.target.value })}
                      >
                        <option>low</option>
                        <option>normal</option>
                        <option>high</option>
                      </select>
                    </div>
                  </div>
                  {tool(
                    'Move task up',
                    '↑',
                    () => {
                      if (i) {
                        const tasks = [...note.tasks];
                        [tasks[i - 1], tasks[i]] = [tasks[i], tasks[i - 1]];
                        onChange({ tasks });
                      }
                    },
                    i === 0,
                  )}
                  {tool(t.cancelled ? 'Restore task' : 'Cancel task', t.cancelled ? '↶' : '×', () =>
                    updateTask(t.id, { cancelled: !t.cancelled, done: false }),
                  )}
                </div>
              ))}
              <form
                className="ad-add-task"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (task.trim()) {
                    onChange({
                      tasks: [
                        ...note.tasks,
                        { id: crypto.randomUUID(), text: task.trim(), done: false },
                      ],
                    });
                    setTask('');
                  }
                }}
              >
                <span>＋</span>
                <input
                  aria-label="New task"
                  placeholder="Add a little intention…"
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                />
                <button>Add</button>
              </form>
            </section>
          ) : note.type === 'flashcard' ? (
            <div className="ad-flashcard">
              <small>{flip ? 'THE ANSWER' : 'A QUESTION WORTH KEEPING'}</small>
              <textarea
                aria-label={flip ? 'Flashcard answer' : 'Flashcard question'}
                value={(flip ? data.back : data.front) || ''}
                onChange={(e) =>
                  onChange({
                    text: JSON.stringify({ ...data, [flip ? 'back' : 'front']: e.target.value }),
                  })
                }
              />
              <button onClick={() => setFlip(!flip)}>
                ↻ {flip ? 'Question' : 'Reveal answer'}
              </button>
            </div>
          ) : note.type === 'countdown' ? (
            <div className="ad-countdown">
              <input
                aria-label="Countdown caption"
                placeholder="Something to look forward to…"
                value={data.caption || ''}
                onChange={(e) =>
                  onChange({ text: JSON.stringify({ ...data, caption: e.target.value }) })
                }
              />
              <strong>
                {Math.floor(remaining / 86400000)}
                <small> DAYS </small>
                {Math.floor(remaining / 3600000) % 24}
                <small> HR </small>
                {Math.floor(remaining / 60000) % 60}
                <small> MIN</small>
              </strong>
              <input
                type="datetime-local"
                aria-label="Countdown target"
                value={data.deadline || ''}
                onChange={(e) =>
                  onChange({ text: JSON.stringify({ ...data, deadline: e.target.value }) })
                }
              />
            </div>
          ) : isRaw ? (
            <>
              {note.type === 'markdown' && (
                <button className="markdown-toggle" onClick={() => setPreview(!preview)}>
                  {preview ? 'Edit Markdown' : 'Preview Markdown'}
                </button>
              )}
              {note.type === 'markdown' && preview ? (
                <div
                  className="ad-prose markdown-preview"
                  dangerouslySetInnerHTML={{ __html: markdown(note.text) }}
                />
              ) : (
                <textarea
                  className={'ad-textarea ' + (note.type === 'code' ? 'ad-code' : '')}
                  aria-label="Note content"
                  placeholder={
                    note.type === 'calculation' ? '(240 + 80) * 0.18' : 'Begin anywhere…'
                  }
                  value={note.text}
                  onChange={(e) => onChange({ text: e.target.value })}
                />
              )}
              {note.type === 'calculation' && (
                <output className="ad-calculation">{calculate(note.text)}</output>
              )}
            </>
          ) : (
            <EditorContent editor={editor} />
          )}
          {!!note.attachments.length && (
            <div className="ad-attachments">
              {note.attachments.map((a) => (
                <button
                  key={a.id}
                  onClick={() => action(() => window.aether.openAttachment(note.id, a.id))}
                >
                  ↗ {a.name} <small>{Math.ceil(a.size / 1024)} KB</small>
                </button>
              ))}
            </div>
          )}
        </div>
        <InkCanvas
          strokes={note.ink}
          active={ink}
          onChange={(ink) => onChange({ ink })}
          onGesture={gesture}
          onStatus={setMessage}
        />
      </div>
      {menu && (
        <div className="ad-find">
          <input
            aria-label="Find text"
            placeholder="Find…"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <input
            aria-label="Replace text"
            placeholder="Replace…"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
          {tool('Find next', 'Find', () => {
            if (!find) return;
            if (isRaw) {
              const field = body.current?.querySelector('textarea');
              if (field) {
                const at = field.value.indexOf(find, field.selectionEnd);
                const next = at < 0 ? field.value.indexOf(find) : at;
                if (next >= 0) {
                  field.focus();
                  field.setSelectionRange(next, next + find.length);
                }
              }
            } else if (editor) {
              const matches: { from: number; to: number }[] = [];
              editor.state.doc.descendants((node, pos) => {
                if (node.isText && node.text) {
                  let start = 0,
                    index;
                  while ((index = node.text.indexOf(find, start)) !== -1) {
                    matches.push({ from: pos + index, to: pos + index + find.length });
                    start = index + find.length;
                  }
                }
              });
              const match = matches.find((m) => m.from >= editor.state.selection.to) || matches[0];
              if (match) editor.chain().focus().setTextSelection(match).run();
              setMessage(matches.length + ' matches');
            }
          })}
          {tool('Replace all', 'Replace', () => {
            if (!find) return;
            if (isRaw) onChange({ text: note.text.replaceAll(find, replacement) });
            else if (editor) {
              const tr = editor.state.tr,
                matches: { from: number; to: number }[] = [];
              editor.state.doc.descendants((node, pos) => {
                if (node.isText && node.text) {
                  let start = 0,
                    index;
                  while ((index = node.text.indexOf(find, start)) !== -1) {
                    matches.push({ from: pos + index, to: pos + index + find.length });
                    start = index + find.length;
                  }
                }
              });
              for (const m of matches.reverse()) tr.insertText(replacement, m.from, m.to);
              editor.view.dispatch(tr);
              setMessage(`${matches.length} replacements`);
            }
          })}
        </div>
      )}
      <footer className="ad-note-footer">
        <span role="status">{message || 'Saved locally · a little space, all yours.'}</span>
        <span className="ad-input-mode">{ink ? 'INK MODE · draw on the paper' : 'TYPE MODE'}</span>
      </footer>
    </article>
  );
}
export function calculate(source: string): string {
  try {
    if (!source.trim()) return '0';
    if (source.length > 400) return 'Expression too long';
    const tokens = source.match(/\d*\.?\d+(?:e[+-]?\d+)?|[()+\-*/%^]/gi) || [];
    if (tokens.join('') !== source.replace(/\s/g, ''))
      return 'Use numbers and arithmetic operators';
    let i = 0;
    const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };
    const parse = (min: number): number => {
      const t = tokens[i++];
      let left: number;
      if (t === '(') {
        left = parse(0);
        if (tokens[i++] !== ')') throw Error();
      } else if (t === '-' || t === '+') left = (t === '-' ? -1 : 1) * parse(3);
      else {
        left = Number(t);
        if (!Number.isFinite(left)) throw Error();
      }
      while (i < tokens.length && (prec[tokens[i]] ?? -1) >= min) {
        const op = tokens[i++],
          right = parse(prec[op] + (op === '^' ? 0 : 1));
        left =
          op === '+'
            ? left + right
            : op === '-'
              ? left - right
              : op === '*'
                ? left * right
                : op === '/'
                  ? left / right
                  : op === '%'
                    ? left % right
                    : left ** right;
      }
      return left;
    };
    const result = parse(0);
    return i === tokens.length && Number.isFinite(result)
      ? result.toLocaleString()
      : 'Check the expression';
  } catch {
    return 'Check the expression';
  }
}

function markdown(source: string) {
  const escaped = source.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return safe(
    escaped
      .replace(/^### (.+)$/gm, '<h3>$1</h3>')
      .replace(/^## (.+)$/gm, '<h2>$1</h2>')
      .replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>'),
  );
}
