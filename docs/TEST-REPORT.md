# Test report
Environment: Windows 10/11, Node 24, npm.

- `npm test`: **PASS**, 19/19 tests.
- `npm run build:admin`: **PASS**.
- `npm run website:build`: **PASS**.
- `node --check` for admin modules, migration, Supabase adapter, Electron main/preload: **PASS**.
- Windows NSIS installer: **PASS**, generated `release/Made By Us Admin Setup 0.1.0.exe` (81,970,511 bytes).
- Installer SHA-256: `189CF3E6A0AA3C94F5CDDE6AFF0D83607AC5120EAC877E02C8C231090790B08C`.
- `npm audit --registry=https://registry.npmjs.org`: **FAIL/REPORT ONLY**, 29 advisories (2 critical, 15 high, 12 moderate). Forced upgrades are breaking and were not applied.
- Live Supabase migrations/RLS/storage/Auth and Edge Function execution: **BLOCKED**, credentials not supplied.
- Live Resend delivery: **BLOCKED**, credentials and recipient not supplied.
- Installer installation/launch/uninstall and real PDF visual review: **NOT COMPLETED** in an interactive desktop session.
