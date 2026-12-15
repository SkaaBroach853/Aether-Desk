# Development status

Updated 15 December 2026. This records implemented scope, not certification of the entire original specification.

| Phase                                   | Actual progress                                                                                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Structure/database                  | D-drive monorepo initialized; pinned dependencies; SQLite migration, transactions, indexes, FTS, managed attachments and encryption implemented                         |
| 2 — Floating notes                      | Native frameless independent windows, persistence, pin/lock, resize, opacity, collapse, snapping, monitor recovery, tray and shortcuts implemented                      |
| 3 — Editor/checklists                   | Tiptap rich text, tables, styles, find/replace, checklist controls, specialized templates and autosave implemented; advanced editor gaps documented                     |
| 4 — Clipboard/duplication               | Awaited native copy/cut/paste, separate duplication, text/rich text/URL library, opt-in monitoring and privacy controls implemented                                     |
| 5 — Gravity/trash                       | Intentional triple-click detector, persisted deletion, native falling window motion, visual effect variants, undo and exact 24-hour lifecycle implemented               |
| 6 — Vault/backups                       | Permanent move/copy vault, folders/tags/favorites, 100 content revisions, encrypted notes, backup retention and validated restore implemented                           |
| 7 — Ink/gestures                        | Pointer vector ink, tool treatments, pressure/tilt storage, eraser/lasso/undo, safe task gestures implemented; advanced recognition absent                              |
| 8 — Appearance/physics                  | Color/material options, ten themes, reduced motion, spring/snap/bounds helpers and gravity implemented; physical paper simulation is simplified                         |
| 9 — Workspace/productivity              | Grid/list/corkboard/grouped/bounded canvas, search, palette, custom templates, Focus Bubble and reference glass notes implemented; advanced workflows absent            |
| 10 — Chrome                             | MV3 package, explicit pairing, authenticated capture/open protocol, site controls and temporary page highlighting implemented; browser installation/handoff manual      |
| 11 — Security/accessibility/performance | Isolated sandboxed renderer, CSP, HTML sanitization, validated IPC, encryption boundary, keyboard dialogs and measured performance; no independent audit                |
| 12 — Verification/package               | Executed automated checks and real Windows distribution builds; final evidence in TEST_REPORT.md; clean Windows 11 and hardware display/stylus matrix remain unverified |

Relevant checks were run during implementation. A failing encryption-at-rest test exposed residual FTS terms; rebuilding/compacting the index fixed the issue. GUI tests exposed timing assumptions and DPI rounding in native-window assertions; assertions now wait for native state and allow pixel rounding. Successful final commands and actual measurements are recorded separately; no unexecuted check is described as passing.

Version 1.0.1 verification: **57 unit/integration tests and seven Electron scenarios passed**. The installed 1.0.1 executable passed all seven scenarios; upgrade data retention, portable launch/exit, tray behavior and ten default shortcuts also passed. Visible ink, scrolling/reopening, compact note settings and actual desktop transparency are covered. Gravity now uses a transparent layer with a textured bending mesh and drag-limited flutter. Evidence and unverified hardware/browser cases are recorded in TEST_REPORT.md.
