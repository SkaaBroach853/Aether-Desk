# Build guide

Use Windows x64 and Node >=22.12. All commands run from `D:\AetherDesk`. `.npmrc` pins npm cache to D. The environment wrapper sets Electron/Electron Builder caches and managed temporary paths to D. Set the same cache/TEMP variables before the initial `npm ci` as shown in README.md.

```powershell
npm ci
npm run icons
npm run verify
npm run extension
npm run package
```

`build.mjs` bundles Electron main/preload with esbuild and builds the React renderer with Vite. All third-party JavaScript is bundled; SQLite is supplied by Electron's Node runtime. There is no native addon rebuild or dependency on a user-installed Node runtime. Dependencies and transitive versions are recorded in the lockfile.

Electron 45 uses an asynchronous native clipboard API; code awaits `ClipboardItem` writes before cutting content. See [Electron clipboard documentation](https://www.electronjs.org/docs/latest/api/clipboard). Packaging uses [Electron Builder NSIS and portable targets](https://www.electron.build/v26/docs/nsis/). `signExecutable: false` skips signing while keeping original application icon and version resource editing enabled.

Expected outputs:

```text
release/AetherDesk-Setup.exe
release/AetherDesk-Portable.exe
release/AetherDesk-Chrome-Extension.zip
release/win-unpacked/Aether Desk.exe
```

The installer is assisted, per user and prefers D. NSIS installer branding is generated from original SVGs. It separately asks about deleting user data during uninstall, defaulting to retention. Sign-in startup is configured inside the app.

`npm run measure` records actual performance data. `npm run test:e2e` launches Electron, so a Windows desktop session is required. To exercise packaged files, set `AETHER_PACKAGED` to the installed or unpacked executable and use the packaged test script described in TEST_REPORT.md. Tests use isolated D-drive storage roots and never the everyday database.

If a host sets `ELECTRON_RUN_AS_NODE`, the development/build launcher removes it before launching Electron. Do not work around OS or browser security warnings by disabling those protections. Code signing and clean-machine Windows 11 certification remain release work.

If a dependency installer was run with lifecycle scripts disabled and the Electron binary is missing, run `node node_modules/electron/install.js` with `ELECTRON_CACHE` set to the D-drive cache. `node scripts/smoke-dev.mjs` verifies the development server and native persistence independently of the packaged application.
