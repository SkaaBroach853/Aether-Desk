# Performance report

These measurements are the 1.0.0 baseline. The 1.0.1 paper animation was visually verified on the Windows desktop but has not received a separate animation CPU/FPS benchmark.

Measured on 15 December 2026 in the available Windows 10 x64 desktop session, using Electron 45.7.0 / bundled Node 24.23.0. Raw evidence: `storage/logs/performance.json`. Run `npm run measure` to reproduce with a new isolated D-drive database.

| Measurement                                            | Observed sample                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------- |
| Launch through Playwright to visible workspace heading | 2,717.0 ms                                                             |
| Library created for measurement                        | 100 real SQLite notes                                                  |
| Note creation median through IPC                       | 29.7 ms                                                                |
| Note creation p95 through IPC                          | 64.3 ms                                                                |
| Snapshot of 100 notes                                  | 122.0 ms                                                               |
| Aggregate process working sets                         | 475,728 KB (about 465 MiB; shared pages may be counted more than once) |
| Aggregate private bytes                                | 284,716 KB (about 278 MiB)                                             |
| Five-second process CPU sample                         | 0.51% summed reported process percentages                              |
| 120 active-window requestAnimationFrame samples        | mean 16.45 ms; maximum 17.30 ms                                        |

This was a single development-build run, with other build activity on the machine. Startup includes automation connection and renderer readiness; it is not an isolated cold-boot benchmark. Frame timing measures scheduling in the active workspace, not cinematic effect rendering under load. After a baseline API call and two seconds of settling, a five-second sample reported summed process CPU usage of 0.51% (main 0.28%, renderer 0.18%, GPU 0.01%, utility 0.04%). These are Electron process percentages over a short interval, not a long-duration system idle benchmark.

Static SVG ink and paper styles do not run idle simulations. Native gravity timers run only while a note falls. A countdown updates only while its editor is mounted. Background cleanup/clipboard/reminder/backup checks have explicit intervals. Full-library snapshots and in-memory filtering remain the main scaling limitation; no benchmark for 10,000 notes, extended idle operation or weak hardware has been completed.
