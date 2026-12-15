# Test report

Executed on 15 December 2026, Windows 10 build 19045, x64, development Node 22.17.0, Electron 45.7.0 with bundled Node 24.23.0. Tests use isolated storage beneath `D:\AetherDesk\storage\cache`, not the everyday library.

## Executed source verification

`npm run verify` completed with all four command exit codes zero. Machine-readable evidence: `storage/logs/verification.json`.

- TypeScript strict check: passed.
- Production Vite/esbuild build: passed.
- Vitest: **57 tests passed across 7 files**.
- Playwright Electron: **7 end-to-end tests passed** in the 1.0.1 source-build verification run.

Unit/integration coverage includes create/edit/duplicate, real SQLite persistence, exact 24-hour boundary and repeat-delete behavior, cleanup on restart, vault protection and copy mode, revision restoration, template conversion, metadata edits preserving content history, encrypted locked-note positioning, attachment ownership, backup expiry filtering, malformed-import rollback, SQL-as-data, clipboard duplicate/favorite handling, vector pressure/tilt serialization, gesture confidence/mode gating, triple-click drag safety, negative-coordinate monitor bounds, springs, authenticated encryption/tag failure, independent ZIP-reader interoperability and recovery after a forcibly terminated writer.

The seven real Electron scenarios exercise:

1. Editing and native clipboard copy, floating/pinned notes, intentional header triple-click, persisted trash, undo, vault and relaunch persistence.
2. Pointer-drawn ink with undo/redo, a deliberate task tick, cut-and-undo, sanitized HTML and renderer Node isolation.
3. Managed attachments; JSON/TXT/Markdown/PDF/PNG/ZIP files; backup restore; locked readable-export refusal; native collapse, bounds recovery and shortcut registration.
4. Paired local browser capture and rejection of an invalid pairing key.
5. Plain `null` text remains editable; forced write failure blocks closing, Retry saves the retained patch, and a later field edit resends an earlier failed field.
6. A regular floating note produces visible ink pixels, retains rapid strokes, supports undo/redo, draws after scrolling, restores its ink after reopening, and exposes the compact settings menu with keyboard dismissal.
7. A transparent native paper overlay preserves colored handwriting and draws over a blue checkerboard. An actual Windows desktop capture verifies both the visible paper ink and the backdrop outside it. The note title also contains a closing script tag to exercise safe texture/config handling. Evidence: `storage/logs/ink-fixed.png`, `paper-desktop.png`, `paper-overlay.png`.

## Packaged artifacts and installation

NSIS installer, portable executable and extension ZIP were generated. Packaged/installed runtime and launcher results are recorded below; source-run success alone does not establish packaged behavior.

The packaged test script was run against the installed executable. The actual per-user NSIS installer completed with exit code **0**, installed at `D:\AetherDesk\Application`, retained the existing storage sentinel during upgrade, and the installed executable passed all **7 scenarios**, including two simultaneous floating windows, visible ink and scrolling/reopening, native paper transparency, and forced save-failure recovery. Product resources were verified as `Aether Desk`, `Aaditya Devadiga`, version `1.0.1`. Evidence: `storage/logs/installation.json`.

The actual `AetherDesk-Portable.exe` self-extracting launcher was started with an isolated D-drive TEMP/storage directory. It reached the workspace, created one native runtime window, closed normally and returned exit code **0**. The complete smoke sequence took **16.25 seconds**, including extraction and shutdown; this is not the application startup benchmark. Evidence: `storage/logs/portable-smoke.json`.

A separate installed launch with test mode disabled verified close-to-tray behavior and successful registration of all **10 default global shortcuts** in this Windows session. Evidence: `storage/logs/tray-smoke.json`. This does not establish shortcut availability on every user's machine or Windows notifications after sign-in.

`Get-AuthenticodeSignature` reports `NotSigned` for the installer and installed executable. No code-signing result is claimed.

SHA-256 checksums are recorded in `release/SHA256SUMS.txt` and `release/RELEASE_MANIFEST.json`. The installed `app.asar` matches the final unpacked package byte for byte. The final installed and portable checks used the 1.0.1 distributions containing the ink, transparent fall and compact settings fixes.

To repeat the distribution checks:

```powershell
node scripts/test-packaged.mjs
powershell -NoProfile -File scripts/test-installed.ps1
powershell -NoProfile -File scripts/smoke-portable.ps1
node scripts/smoke-tray.mjs
```

## Findings corrected during testing

- Encryption initially left deleted plaintext terms in FTS segments. Rebuild plus database compaction fixed the at-rest test.
- The native Electron 45 clipboard is asynchronous. Cut now waits for write completion.
- Metadata-only movement formerly created content revisions; this no longer displaces content history.
- Raw-to-rich template conversion and locked encrypted geometry were corrected and regression tested.
- GUI assertions now wait for asynchronous pin updates and allow native DIP rounding for collapsed height.
- Failed patches now remain dirty, merge into later writes and retry on close. Backup, export and native note lifecycle operations also wait for the relevant editors to save.
- Silent upgrades now retain storage without displaying the interactive uninstall data-removal prompt. The upgrade sentinel was retained.
- Plain JSON-like text no longer crashes template parsing. Partial imported payloads receive defaults, and malformed task dates/priorities and ink pressure/tilt are rejected before mutation.
- The former ink test verified saved points without detecting a malformed SVG path. Visible-pixel coverage exposed and verifies the rendering fix. Full-height drawing and viewport-anchored pen controls are now covered.
- Opaque native falling windows were replaced with a transparent, click-through layer. Desktop compositing checks caught window stacking; the paper now moves above the backdrop. Overlapping texture clips and continuous lighting remove visible mesh seams.

The Vite development server was separately launched and used to edit a real persisted note. Evidence: `storage/logs/development-smoke.json`. Its React Refresh CSP allowance applies only to development; packaged builds retain the strict policy.

## Not verified

No clean Windows 11 install, physical multi-monitor disconnect, every OS scaling setting, hardware stylus pressure matrix, actual login startup, prolonged sleep/resume, screen reader audit, Chrome unpacked-install/OS handoff, antivirus certification, signed build or independent security review has been performed. Performance evidence has its own limits in PERFORMANCE_REPORT.md. These items are not passing tests.
