# Database schema

Database: `D:\AetherDesk\storage\database\aether.sqlite`.

Schema version 1 uses `PRAGMA user_version` migrations. Opening a newer unknown schema fails rather than guessing. Foreign keys are enabled, writes use WAL with `synchronous=FULL`, and lifecycle mutations use `BEGIN IMMEDIATE` transactions. `PRAGMA integrity_check` runs before backup.

| Table                | Stored information                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notes`              | ID, template, creation/modification time, status, exact trash timestamps, revision, encryption flag, salt, structured payload, public appearance/geometry |
| `attachments`        | Unique attachment ID, owning note FK, managed storage name, metadata/encrypted metadata, size, creation time                                              |
| `revisions`          | Sequence, unique revision ID, note FK, timestamp and plain/encrypted content snapshot; latest 100 content revisions                                       |
| `tags` / `note_tags` | Unique case-insensitive tags and note associations                                                                                                        |
| `clipboard_history`  | Plain/rich text, timestamp, favorite and category; latest 100 nonfavorite entries plus favorites                                                          |
| `settings`           | Validated JSON settings and shortcut configuration                                                                                                        |
| `note_search`        | FTS5 title/body/task/tag index for unencrypted notes                                                                                                      |

The structured payload contains HTML/plain text, tasks, vector ink, folder, tags, note appearance and positions. Separate tables for every template, checklist, pen and theme are not created; this implementation uses validated structured payloads and settings. Folder names are strings. Workspace navigation currently filters in memory; the FTS index is maintained for future paged search but is not the UI search backend.

The database enforces that non-trash notes have null deletion/expiry fields. Trash records satisfy `expires_at = trashed_at + 86400000`. Expiration indexes support cleanup. Attachment and revision rows cascade when their note is permanently removed. Managed binaries use generated UUID `.bin` names and are resolved through note ownership checks; user-provided attachment names never form storage paths.

On encryption, the current payload, previous content revisions, attachment bytes and attachment names/MIME metadata are authenticated ciphertext. Public geometry/appearance, note template and timestamps remain visible. Encrypted notes are removed from tag and full-text indexes. A full-text rebuild plus SQLite compaction removes old terms from the current database; this is not a promise of forensic erasure from disk or old backups.

Backups are versioned `.adbackup` JSON bundles with original records and base64 managed attachments. Restore recomputes trash expiration from deletion time, filters expired records, validates all data, stages managed files and commits replacement atomically. Attachment IDs may change during import/restore; the current UI resolves attachments from their restored note records rather than embedded file URLs.
