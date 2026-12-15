# Security

## Boundary

This is a local application, not a hardened multi-user security product. A malicious process with this Windows account's permissions can inspect process memory, read ordinary notes and manipulate local files. The app does not defend against an administrator, keylogger, compromised OS or physical disk forensics. Do not claim an independent security audit.

## Electron

Renderers use context isolation, disabled Node integration and the Electron sandbox. The preload exposes named operations rather than raw `ipcRenderer`. Main-process requests check registered top-level renderer senders. Payloads, note IDs, settings, attachment ownership and file size are validated. File pickers own import/export paths. A restrictive CSP disallows remote scripts, frames and objects. Production renderer HTTP(S) traffic is blocked; external HTTP(S)/mailto links open through Windows. HTML entering the editor is sanitized with DOMPurify. Unsafe attachment types are not launched automatically.

## Encrypted notes

Passwords derive 256-bit keys through scrypt with a random 16-byte salt, N=32768, r=8, p=1 and bounded memory. AES-256-GCM uses a fresh random 12-byte nonce for each message, authenticates a context string and verifies a 16-byte tag. Current note content, ink, tasks, tags/folder, revision payloads and managed attachment bytes/metadata are encrypted. Keys stay in main-process memory and are zeroed on lock/close where practical; JavaScript/OS copies cannot be guaranteed erased. Passwords are not stored.

Template, geometry, appearance, status, timestamps and attachment sizes are public metadata. The entire vault is not encrypted by a separate master key. Plain notes and clipboard history are not encrypted. Explicit readable exports and copying unlocked content intentionally leave the encrypted boundary. Opening an encrypted attachment requires the user to select a decrypted export file.

Encryption rebuilds the current FTS index and compacts SQLite. Previously created backups, clipboard copies, explicit exports, Windows caches, paging files and storage device remnants can still contain earlier plaintext. Normal deletion does not guarantee forensic erasure. Back up important passwords separately; there is no recovery backdoor.

## Chrome pairing

Pairing requires a desktop confirmation and generates a random 256-bit bearer key. The extension keeps it in browser-local storage; the app keeps it in `storage/settings/browser-pairing.json`. Re-pairing revokes the old key. Requests validate the key with constant-time comparison, constrain payload size, enforce a five-minute timestamp window, check a nonce and escape captured text. Only supported actions are accepted. No local HTTP server is started.

The URL protocol passes the key through a local process command line. Another process running as this user may inspect it. This mechanism protects against unpaired web requests; it does not isolate mutually hostile processes under the same account. A native messaging host with extension-origin allowlisting is a future hardening option.

## Dependency status

Electron and direct libraries are pinned. The executed npm audit originally found one high build-time archive dependency; patched `tar` and `minimatch` overrides removed high findings. The remaining audit reports **10 moderate findings in build-tool transitive dependencies**, mainly legacy glob consumers under electron-builder. No application runtime npm modules are shipped separately: compiled renderer/main bundles and Electron are packaged. This does not make bundled code vulnerability-free. Review `storage/logs/dependency-audit.json` before distributing releases; do not run untrusted build trees or archives.

Executables are unsigned. No signing certificate was available; OS security controls are retained.
