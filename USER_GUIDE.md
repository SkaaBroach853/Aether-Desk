# User guide

## Aether Space

Choose **New note** or press **Ctrl+N**. The adjacent arrow opens all starting templates. Search matches title, plain text, tasks, tags and folders. Use the type filter and sort control to narrow a collection. Gallery, list, corkboard and a board grouped by type offer different arrangements. The canvas is a bounded 2,000 × 1,600 logical-pixel area; drag cards to arrange them.

Click a card to edit. Edits save locally as you type. If a write fails, keep the window open, resolve the reported problem and use **Retry**. Closing also retries pending edits and stays open when saving fails. Its action menu offers duplication, desktop floating, favorites, vault storage and Gravity Drop. The editor's folder and comma-separated tag fields organize notes. The star marks a favorite. **Ctrl+K** opens the command palette; Tab and Enter operate commands.

## Desktop notes

The header has three quick controls: **Pin**, **Ink** and **⋯ Note settings**, plus Close. Ink highlights while drawing is enabled; click it again to type. The three-dot menu holds color/paper appearance, position lock, text formatting, template, clipboard, attachment, vault and deletion actions. Desktop notes also have collapse and minimize there. Escape closes settings and returns keyboard focus to the three-dot button.

**Float on desktop** opens an independent frameless window. Drag its grip, resize at its native border, or pin it above other applications. The position lock prevents dragging and native resizing; it is separate from password protection. Paper appearance controls change material, color, opacity and rotation. Desktop-only controls collapse/expand the window, move it to the next display, or use Focus Bubble to hide other notes. **Settings → Workspace → Restore all floating notes** ends the focus view.

Closing a floating note closes its window while retaining the note. Open desktop windows and their positions are remembered on normal quit. Removed displays trigger bounds recovery. **Ctrl+Alt+A** or the tray menu shows/hides notes.

## Editing and tasks

The rich toolbar formats text, headings, lists, links, tables, font size, font family and color. Selecting text emphasizes the contextual toolbar. Use find-next or replace-all at the bottom. Standard keyboard clipboard/undo shortcuts work in Tiptap. The explicit cut button removes content only after a successful clipboard write. Separate note-action undo controls also cover checklist and programmatic changes.

Checklist and planner tasks support completion, cancellation/restoration, order, priority and due dates. Task due dates can trigger native notifications while the app is running; they are not Windows scheduled tasks. Weekly templates start with dated weekday intentions. Flashcards flip between question and answer. Countdown notes show a target date/time. Calculation notes accept numeric arithmetic and parentheses without JavaScript evaluation. Markdown preview supports basic headings, bold and inline code; it is not a full Markdown implementation.

Use **⋯ → Attach file** for managed attachments up to 25 MB each. Common images, PDFs and text files can open through Windows. Opening an encrypted attachment first requires an explicit decrypted export destination. Large attachments remain managed files; JSON backups and ZIP export include their bytes.

## Ink and gestures

Toggle **Ink** to draw. Select a tool, width, opacity and color. Pressure and tilt are captured from supported pens; a mouse uses simulated constant pressure. Erasing, lasso selection and ink undo/redo preserve vector strokes. See GESTURE_GUIDE.md for intentional gesture mode.

## The Drop Zone

Triple-click the empty header grip deliberately, or use **Delete note / Gravity Drop**. The note enters trash in a committed transaction before any animation begins. Undo restores it. A trashed note expires exactly 24 hours after deletion. Cleanup runs on startup, resume and periodically while running. If the machine/app is off, overdue cleanup occurs on the next launch. Restore individual notes or select several and choose **Restore to space**. Permanent removal requires a native confirmation.

## The Aether Vault and custom templates

**Save to Vault** moves or copies the note according to Workspace settings. Vault notes do not expire. Use folders, tags, favorites, search and revision history. Return a vault note to space through its action menu. The editor's **Save as custom template** action creates a permanent copy in the vault's `Templates` folder; it then appears in the template picker.

The lock/shield actions encrypt an individual note or lock an already encrypted note for the current session. Closing the app forgets all in-memory decryption keys. A lost password cannot be recovered. The vault itself has no separate whole-vault master password.

## Aether Clip and backups

Clipboard monitoring starts off. Explicitly enable it in Privacy settings or use **Capture clipboard**. Privacy mode prevents monitoring and history retention. Sensitive detection is imperfect. Clear history from the library or settings. No clipboard data is sent to a server.

Create and restore backups under Settings → Data. Retention is a count of completed backups. Readable exports require protected notes to be unlocked; JSON and ZIP retain ciphertext. TXT/Markdown/PDF export readable text and task summaries. PNG exports the newest selected note at high resolution with its ink. JSON/ZIP are the complete archival formats.
