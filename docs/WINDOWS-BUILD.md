# Building the Windows installer

On Windows 10/11 with Node 22+:
1. `npm install`
2. `npm test`
3. `npm run desktop:build` → `release/Made By Us Admin Setup 0.1.0.exe` (NSIS, per-user, folder selectable).
Quick check without an installer: `npm run desktop:pack` → `release/win-unpacked/Made By Us Admin.exe`.

- **Built on Windows.** The unsigned NSIS installer was produced successfully. Interactive install, launch, PDF visual review, persistence and uninstall remain to be performed.
- The installer is **unsigned**, so Windows SmartScreen will warn. A code-signing certificate is a pending decision.
- Desktop data lives in the app profile (`%APPDATA%\Made By Us Admin`). Back up via Settings → Download backup.
- No auto-update is configured.
