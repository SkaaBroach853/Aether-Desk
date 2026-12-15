# Installation

## Requirements

- Windows 10 or Windows 11, x64.
- Writable `D:\AetherDesk` and adequate disk space for Electron, notes and backups.
- No administrator rights for normal use; the installer is per user.

## Installer

Open `D:\AetherDesk\release\AetherDesk-Setup.exe`. The assisted installer offers a directory selector and defaults to `D:\AetherDesk\Application`. It creates Start menu and optional desktop shortcuts. Application data stays at `D:\AetherDesk\storage` independently of the executable directory.

The executable is unsigned. Windows may display an unknown publisher or SmartScreen prompt. Inspect the artifact and follow your normal Windows approval process; do not turn off operating-system protections.

Launch at sign-in is optional in **Settings → Workspace**. Closing Aether Space keeps the app running in the tray when that preference is enabled. Choose **Quit Aether Desk** in the tray to exit fully.

## Portable executable

Open `release\AetherDesk-Portable.exe`. No Node installation or server is required. The launcher self-extracts using the Windows temporary-directory mechanism; the actual application redirects its user data, session, logs and managed temporary files to D. The portable program uses the same D-drive note library as the installed app. For a D-only extraction session, set `TEMP` and `TMP` to `D:\AetherDesk\storage\cache\tmp` before launching it.

## Chrome extension

1. Extract `release\AetherDesk-Chrome-Extension.zip` to a D-drive folder.
2. In `chrome://extensions`, enable Developer mode and choose **Load unpacked** for that folder.
3. Open the installed desktop application. Under **Settings → Privacy**, choose **Pair Chrome extension** and approve the pairing dialog.
4. Paste the copied key into the extension popup and save it.
5. Capture selected text or a link. Approve Chrome's request to open Aether Desk when prompted.

Captures work on normal HTTP(S) pages. Chrome internal pages, the extension store and other restricted pages may reject scripts. Website highlighting lasts until page reload. Site controls and recent capture history stay inside the browser profile. Re-pairing revokes the previous key. Unpacked extension installation and the final Chrome-to-Windows handoff remain manual checks.

## Uninstall

Use Windows Installed Apps or the included uninstaller. Data is retained by default. Interactive uninstall separately asks whether to remove `D:\AetherDesk\storage`; its default is **No**. Silent removal and upgrades retain storage automatically. This removes application notes and backups only when deliberately accepted during interactive uninstall. Source code is separate from the installed application.
