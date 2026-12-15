# Architecture

## Process boundaries

`apps/desktop/electron/main.ts` owns native windows, SQLite, file dialogs, attachment files, clipboard access, tray integration, shortcuts, notifications and protocol authentication. Renderers cannot access Node or arbitrary IPC channels. A sandboxed, context-isolated preload exposes the methods in `packages/shared/types.ts`.

`apps/desktop/src/App.tsx` owns the workspace and its accessible dialogs. Zustand owns navigation/view state. Every edit starts an IPC write immediately; pending patches overlay incoming snapshots and are merged into later writes until confirmed. The renderer exposes a drain function that retries pending changes; the main process awaits it before normal window destruction or application quit. A failed drain keeps the window open. A visible Retry action provides recovery. Concurrent edits of one note use last accepted field write; there is no collaborative conflict editor.

`NoteEditor.tsx` integrates Tiptap and specialized note bodies. DOMPurify sanitizes imported and pasted HTML before it reaches the editor. `InkCanvas.tsx` captures Pointer Events and stores pressure/tilt vector samples; Perfect Freehand derives stroke outlines. Idle ink is static SVG.

## Local data

`Repository` uses Node's bundled SQLite implementation, WAL, full synchronous commits, foreign keys, indexes and versioned migrations. Important lifecycle changes are transactions. Active and vault notes have no expiration. A trash note has `expiresAt = deletedAt + 86,400,000`; repeated deletion does not extend this deadline. Startup, resume and minute cleanup remove overdue trash. Normal backup restore filters overdue trash against the current clock.

Structured note payloads contain rich text, tasks, vector ink and organization metadata. Attachment binaries are managed files rather than large SQLite BLOBs. Backups are atomically renamed JSON bundles containing database records and attachment bytes. Restoration validates and stages files before a transaction, then removes superseded managed files. Orphan managed files are recovered on next startup.

## Modules

Gravity Drop captures the saved note into memory, then displays a sandboxed, click-through transparent native overlay. A time-based drag trajectory and textured mesh render flutter, bending and shading; the original editor window closes. Restoring the note closes its transient overlay. This renderer has no preload or IPC access and uses a script-hash CSP. The same mesh renderer handles the default workspace effect.

| Directory                     | Responsibility                                         |
| ----------------------------- | ------------------------------------------------------ |
| `packages/shared`             | Cross-process types and ZIP export                     |
| `packages/editor`             | Real template defaults                                 |
| `packages/gestures`           | Pure conservative recognizer and triple-click detector |
| `packages/physics`            | Spring, snapping, bounds and momentum helpers          |
| `apps/desktop/src/components` | Rich editor and ink interface                          |
| `apps/browser-extension`      | MV3 capture, page highlight and site controls          |

`packages/ui` contains reusable paper contrast selection. `packages/clipboard` reserves the requested monorepo layout; the working clipboard service currently resides in the main process. These modules are not separate published packages.

## Security and external integration

The app follows [Electron's security guidance](https://www.electronjs.org/docs/latest/tutorial/security): local renderer assets, CSP, denied permissions, restricted navigation, isolated preload and validated main-frame senders. Normal renderer HTTP(S) requests are blocked. The development server exception is limited to an explicitly configured loopback URL.

Chrome uses a 256-bit pairing key, five-minute request window and nonce replay checks over a registered `aetherdesk:` URL. There is no unauthenticated network listener. The protocol mechanism is an alternative to native messaging, with a same-Windows-account threat boundary described in SECURITY.md.
