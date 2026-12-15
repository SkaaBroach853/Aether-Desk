# Aether Desk (AD)

**Write it. Swipe it. Keep it. Let it fall.**

Publisher: Aaditya Devadiga

A local-first Windows paper workspace built with Electron, React, TypeScript, Vite, Tailwind, Motion, Tiptap, Perfect Freehand, Zustand and real SQLite. Source, build tools, application storage and release artifacts live under `D:\AetherDesk`.

This is a functional **1.0.1 release candidate**, with documented scope limits. It is not a claim that every advanced feature in the original specification has been completed. Read [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) before distribution.

## Run

- Installer: `release\AetherDesk-Setup.exe`.
- Portable application: `release\AetherDesk-Portable.exe`.
- Optional Chrome extension: `release\AetherDesk-Chrome-Extension.zip`.

Release checksums and artifact sizes are recorded in `release\RELEASE_MANIFEST.json` and `release\SHA256SUMS.txt`.

The executable includes Electron and the compiled interface. Node.js, a development server, an account and an internet connection are not needed for everyday use. A writable D drive is required. These executables are unsigned; Windows may display an unknown-publisher or SmartScreen prompt. Do not disable Windows security controls.

## What works

- Independent frameless desktop notes, native resizing, pinning, opacity, position lock, collapse, display recovery, edge snapping, Focus Bubble and tray quick capture.
- Rich text, tables, links, lists, text styles, checklist tasks, due dates, priorities, code text, Markdown source and preview, arithmetic, flashcards, countdowns and 20 starting templates. Custom templates are permanent vault notes in the `Templates` folder.
- Vector handwriting with pressure and tilt capture, pen presets, erasing, lasso selection, undo/redo and a separate intentional gesture mode.
- Persistent Gravity Drop, exact 24-hour trash expiry, undo, restore and a permanent vault. Deletion does not depend on animation finishing.
- Text/rich-text/URL clipboard history with explicit monitoring consent, duplicate detection, favorites, search and privacy controls.
- Authenticated encryption for individual notes, history and managed attachments; local backup and restore; JSON, TXT, Markdown, PDF, PNG and ZIP export.
- Grid, list, corkboard, grouped board and bounded canvas views; search, folders, tags, favorites, themes, command palette and configurable global shortcuts.
- An optional Manifest V3 extension using paired local protocol capture. No local HTTP server is exposed.

## Develop and verify

Use Node 22.12 or newer (the verified development host uses Node 22.17). From PowerShell:

```powershell
Set-Location D:\AetherDesk
$env:ELECTRON_CACHE = 'D:\AetherDesk\storage\cache\electron'
$env:ELECTRON_BUILDER_CACHE = 'D:\AetherDesk\storage\cache\electron-builder'
$env:TEMP = 'D:\AetherDesk\storage\cache\tmp'
$env:TMP = $env:TEMP
npm ci
npm run dev
```

`npm run verify` checks TypeScript, creates a production build, runs unit/integration tests and launches real Electron end-to-end tests. `npm run icons`, `npm run extension` and `npm run package` create release assets. Exact dependencies are pinned in `package-lock.json`.

See [INSTALLATION.md](INSTALLATION.md), [USER_GUIDE.md](USER_GUIDE.md), [BUILD_GUIDE.md](BUILD_GUIDE.md), [SECURITY.md](SECURITY.md), [TEST_REPORT.md](TEST_REPORT.md) and [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
