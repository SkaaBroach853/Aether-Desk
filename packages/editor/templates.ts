import type { Note, NoteType, Task } from '../shared/types';
const task = (text: string, due?: string): Task => ({
  id: crypto.randomUUID(),
  text,
  done: false,
  ...(due ? { due } : {}),
});
const day = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function templateSeed(type: NoteType): Partial<Note> {
  const base: Partial<Note> = {
    title: 'Untitled note',
    color: '#f5e7a3',
    material: 'paper',
    html: '',
    text: '',
    tasks: [],
    ink: [],
  };
  const rich = (title: string, html: string, text: string, color = '#f5e7a3') => ({
    ...base,
    title,
    html,
    text,
    color,
  });
  switch (type) {
    case 'checklist':
      return { ...base, title: 'One thing at a time', color: '#cde7d8' };
    case 'code':
      return {
        ...base,
        title: 'A thought in code',
        color: '#c9e1f1',
        text: '// An idea worth building.\n',
      };
    case 'clipboard':
      return { ...base, title: 'A useful little clipping', color: '#c9e1f1' };
    case 'daily':
      return {
        ...base,
        title: 'Today, with intention',
        color: '#cde7d8',
        tasks: [
          task('One thing that matters', day(new Date())),
          task('A small step forward', day(new Date())),
        ],
      };
    case 'weekly': {
      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      return {
        ...base,
        title: 'A week of possibilities',
        color: '#dbd1ef',
        tasks: Array.from({ length: 7 }, (_, i) => {
          const date = new Date(monday);
          date.setDate(date.getDate() + i);
          return task(
            date.toLocaleDateString(undefined, { weekday: 'long' }) + ' — one intention',
            day(date),
          );
        }),
      };
    }
    case 'reminder':
      return {
        ...base,
        title: 'A gentle reminder',
        color: '#f0aaa4',
        tasks: [
          {
            ...task('Something important to remember', day(new Date(Date.now() + 86400000))),
            priority: 'high',
          },
        ],
      };
    case 'handwriting':
      return { ...base, title: 'Let your hand lead', color: '#f2eddf', material: 'notebook' };
    case 'sketch':
      return { ...base, title: 'Lines of possibility', color: '#f2eddf', material: 'dotted' };
    case 'glass':
      return {
        ...base,
        title: 'A thought in view',
        color: '#c9e1f1',
        material: 'glass',
        opacity: 0.7,
        pinned: true,
      };
    case 'meeting':
      return rich(
        'A conversation worth keeping',
        '<h2>The conversation</h2><p></p><h2>Decisions</h2><p></p><h2>Next steps</h2><p></p>',
        'The conversation\n\nDecisions\n\nNext steps',
        '#dbd1ef',
      );
    case 'bookmark':
      return rich(
        'A link worth keeping',
        '<h2>A useful corner of the web</h2><p>Paste a link, then add what made it worth keeping.</p>',
        'A useful corner of the web\nPaste a link, then add what made it worth keeping.',
        '#c9e1f1',
      );
    case 'flashcard':
      return {
        ...base,
        title: 'A question worth keeping',
        color: '#f5c9d6',
        text: JSON.stringify({
          front: 'What would you like to remember?',
          back: 'Write the answer here.',
        }),
      };
    case 'kanban':
      return {
        ...base,
        title: 'One step closer',
        color: '#f2d2b3',
        tasks: [
          task('Define the next small step'),
          task('Make it happen'),
          task('Reflect and refine'),
        ],
      };
    case 'countdown':
      return {
        ...base,
        title: 'The next good thing',
        color: '#dbd1ef',
        text: JSON.stringify({ caption: 'Something to look forward to', deadline: '' }),
      };
    case 'attachment':
      return rich(
        'A little collection',
        '<p>Use + File to keep images and documents with this note.</p>',
        'Use + File to keep images and documents with this note.',
        '#f2eddf',
      );
    case 'markdown':
      return {
        ...base,
        title: 'Words, simply',
        color: '#f2eddf',
        text: '# A little room to think\n\nWrite **something worth keeping**.\n',
      };
    case 'calculation':
      return {
        ...base,
        title: 'A little arithmetic',
        color: '#cde7d8',
        material: 'graph',
        text: '(240 + 80) * 0.18',
      };
    case 'brainstorm':
      return rich(
        'What if…',
        '<h2>The idea</h2><p></p><h2>What if…</h2><p></p><h2>One way forward</h2><p></p>',
        'The idea\n\nWhat if…\n\nOne way forward',
        '#f2d2b3',
      );
    case 'secret':
      return { ...base, title: 'A private thought', color: '#dbd1ef' };
    default:
      return base;
  }
}
