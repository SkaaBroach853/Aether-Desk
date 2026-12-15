export type NoteType =
  | 'classic'
  | 'checklist'
  | 'code'
  | 'clipboard'
  | 'daily'
  | 'weekly'
  | 'reminder'
  | 'handwriting'
  | 'sketch'
  | 'glass'
  | 'meeting'
  | 'bookmark'
  | 'flashcard'
  | 'kanban'
  | 'countdown'
  | 'attachment'
  | 'markdown'
  | 'calculation'
  | 'brainstorm'
  | 'secret';
export type NoteStatus = 'active' | 'vault' | 'trash';
export interface InkPoint {
  x: number;
  y: number;
  pressure: number;
  tiltX?: number;
  tiltY?: number;
}
export interface InkStroke {
  id: string;
  tool: string;
  color: string;
  width: number;
  opacity: number;
  points: InkPoint[];
}
export interface Task {
  id: string;
  text: string;
  done: boolean;
  cancelled?: boolean;
  priority?: string;
  due?: string;
}
export interface Attachment {
  id: string;
  name: string;
  size: number;
  mime: string;
}
export interface Note {
  id: string;
  title: string;
  type: NoteType;
  html: string;
  text: string;
  tasks: Task[];
  ink: InkStroke[];
  attachments: Attachment[];
  createdAt: number;
  updatedAt: number;
  x: number;
  y: number;
  width: number;
  height: number;
  monitor: string;
  rotation: number;
  color: string;
  material: string;
  opacity: number;
  pinned: boolean;
  locked: boolean;
  favorite: boolean;
  folder: string;
  tags: string[];
  status: NoteStatus;
  deletedAt: number | null;
  expiresAt: number | null;
  revision: number;
  encrypted?: boolean;
  isLocked?: boolean;
  revealAt?: number;
}
export interface Clip {
  id: string;
  text: string;
  html: string;
  createdAt: number;
  favorite: boolean;
  category: string;
}
export interface Settings {
  theme: string;
  motion: 'off' | 'minimal' | 'balanced' | 'cinematic';
  clipboardMonitoring: boolean;
  privacyMode: boolean;
  minimizeToTray: boolean;
  launchAtLogin: boolean;
  tripleClickMs: number;
  deleteEffect: string;
  backupRetention: number;
  autoBackup: boolean;
  vaultBehavior: 'move' | 'copy';
  fontSize: number;
  shortcuts: Record<string, string>;
}
export interface Snapshot {
  notes: Note[];
  clips: Clip[];
  settings: Settings;
  storagePath: string;
}
export interface Revision {
  id: string;
  noteId: string;
  createdAt: number;
  note: Note;
}
export interface AetherAPI {
  snapshot(): Promise<Snapshot>;
  create(type?: NoteType, seed?: Partial<Note>): Promise<Note>;
  update(id: string, patch: Partial<Note>): Promise<Note>;
  duplicate(id: string): Promise<Note>;
  trash(id: string): Promise<Note>;
  restore(id: string): Promise<Note>;
  vault(id: string): Promise<Note>;
  remove(id: string): Promise<boolean>;
  openNote(id: string): Promise<void>;
  closeNote(id: string): Promise<void>;
  windowAction(action: string, id?: string): Promise<void>;
  copy(text: string, html?: string): Promise<boolean>;
  readClipboard(): Promise<{ text: string; html: string }>;
  clips(action: string, id?: string): Promise<Clip[]>;
  settings(patch: Partial<Settings>): Promise<Settings>;
  backup(): Promise<string>;
  restoreBackup(): Promise<boolean>;
  exportNotes(format: string, ids?: string[]): Promise<string | null>;
  importNotes(): Promise<number>;
  attach(id: string): Promise<Note>;
  openAttachment(noteId: string, attachmentId: string): Promise<void>;
  history(id: string): Promise<Revision[]>;
  restoreRevision(id: string, revisionId: string): Promise<Note>;
  protect(id: string, password: string): Promise<Note>;
  unlock(id: string, password: string): Promise<Note>;
  onChanged(callback: () => void): () => void;
  onCommand(callback: (command: string) => void): () => void;
}
declare global {
  interface Window {
    aether: AetherAPI;
  }
}
export const NOTE_TYPES: { id: NoteType; label: string; symbol: string }[] = [
  ['classic', 'Sticky note', '▧'],
  ['checklist', 'Checklist', '☑'],
  ['code', 'Code snippet', '⌘'],
  ['clipboard', 'Quick clip', '▣'],
  ['daily', 'Daily planner', '☀'],
  ['weekly', 'Weekly planner', '▦'],
  ['reminder', 'Reminder', '◷'],
  ['handwriting', 'Handwriting', '✎'],
  ['sketch', 'Sketchbook', '⌁'],
  ['glass', 'Glass note', '◇'],
  ['meeting', 'Meeting notes', '◉'],
  ['bookmark', 'Bookmark', '↗'],
  ['flashcard', 'Flashcard', '▱'],
  ['kanban', 'Kanban task', '▥'],
  ['countdown', 'Countdown', '◴'],
  ['attachment', 'Attachments', '⊕'],
  ['markdown', 'Markdown', 'M↓'],
  ['calculation', 'Calculator', '∑'],
  ['brainstorm', 'Brainstorm', '✧'],
  ['secret', 'Private note', '♙'],
].map(([id, label, symbol]) => ({ id: id as NoteType, label, symbol }));
export const COLORS = [
  '#f5e7a3',
  '#f5c9d6',
  '#cde7d8',
  '#dbd1ef',
  '#c9e1f1',
  '#f2d2b3',
  '#f2eddf',
  '#f0aaa4',
  '#efc192',
  '#292e38',
  '#ffffff',
];
export const MATERIALS = [
  'paper',
  'recycled',
  'notebook',
  'graph',
  'dotted',
  'kraft',
  'parchment',
  'chalkboard',
  'whiteboard',
  'glass',
  'frosted',
  'holographic',
];
