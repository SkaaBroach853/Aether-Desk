# Changelog

## 1.0.1 release candidate — 15 December 2026

- Fixed malformed ink paths that saved strokes without displaying them. Added visible-pixel, scrolling, rapid-stroke, undo/redo and reopening regression checks.
- Replaced the opaque native falling window with a transparent, non-interactive paper layer. Captured text and handwriting now flutter with drag-limited descent, changing tilt, mesh bending and smooth shading.
- Simplified each note header to Pin, Ink and a three-dot settings menu, plus Close. Moved paper appearance, position lock, template, clipboard, attachments and window actions into settings.

## 1.0.0 release candidate — 15 December 2026

- Created original AD folded-paper branding and the Aether Space stationery interface.
- Implemented native Windows floating notes, durable SQLite storage, rich editing, task lists, ink and deliberate gesture recognition.
- Added transactional Gravity Drop, fixed 24-hour Drop Zone expiry, permanent vault, content history, managed attachments, encrypted notes and local backup/restore.
- Added text clipboard library, privacy controls, themes, command palette, custom templates and optional paired Chrome capture.
- Added real Windows installer/portable packaging, automated unit/integration/Electron checks and measured performance evidence.
- Fixed residual plaintext search terms during encryption, geometry changes consuming content history, encrypted locked-note positioning, template conversion and save-before-close behavior.
- Added failed-write retry/merge protection and save flushing before manual backup, restore and export. Silent upgrades retain user data. Portable startup/protocol registration uses the original launcher path.
- Fixed plain JSON-like text crashing template parsing; normalized partial imported note payloads and validated task dates/priorities and ink pressure/tilt.

Advanced omissions and release validation gaps are explicit in KNOWN_LIMITATIONS.md.
