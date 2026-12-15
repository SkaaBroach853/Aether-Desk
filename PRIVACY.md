# Privacy

Aether Desk has no account system, analytics, telemetry endpoint or cloud sync. Normal notes, ink, managed attachments, settings, logs and backups remain in `D:\AetherDesk\storage`. The interface uses local assets and system fonts. External links open only when requested.

Clipboard monitoring is **off by default**. Enabling it captures text/rich text while running. Privacy mode pauses monitoring and prevents library retention from copy operations. Explicit capture is disabled during privacy mode. Monitoring skips some obvious OTPs, password labels, private keys and token-like content, but detection is imperfect. Pause monitoring before handling sensitive content. Clipboard data is never sent to a server. Favorite clips may outlive the 100-entry ordinary history limit; clear history explicitly when needed.

Ordinary notes, clipboard history and backups are readable by processes with this account's filesystem permissions. Individual note encryption is optional. Passwords cannot be recovered. A readable export, a clipboard copy or a deliberately decrypted attachment is an additional plaintext copy. Backups made before encryption can contain earlier plain content.

Trash content expires 24 hours after deletion. Expiry runs while the app is operating and on next startup/resume. Old backups are independent copies until retention removes them, although normal restoration filters already expired trash. File deletion is not forensic erasure.

The Chrome extension requires explicit pairing, uses browser-local settings and keeps recent website capture history. It has active-tab, scripting, context-menu and storage permissions; no always-on all-site script is installed. Per-site capture can be disabled. Highlighting changes the page only until reload. Clear extension history separately from desktop history.

Logs record startup timings and operational errors, not intentional note text or passwords. Error messages may include selected file paths. Automated test fixtures and performance measurements live under `storage/cache`; they are separate from the everyday note library. Review artifacts before sharing them.
