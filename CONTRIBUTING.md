# Contributing to Lattice Backup

Thanks for helping improve Lattice Backup. English and Chinese contributions are
welcome.

## Before opening an issue

- Search existing issues and the documented limitations.
- Reproduce with the latest release or `main` branch.
- Remove credentials, private host names, personal paths, and unredacted logs.

Use the issue templates for reproducible bugs and feature proposals. Report
security vulnerabilities privately according to `SECURITY.md`.

## Development setup

Prerequisites:

- Node.js 20 or newer.
- Rust stable with Cargo.
- Tauri 2 platform dependencies.
- Windows: Visual Studio C++ Build Tools and WebView2.
- macOS: Xcode Command Line Tools.
- Linux: WebKitGTK 4.1, GTK development packages, and the other Tauri 2
  prerequisites.

```bash
npm ci
npm run prepare:media
npm run app
```

Windows scripts:

```powershell
.\scripts\run-dev.ps1
.\scripts\build.ps1
```

The scripts auto-detect Cargo and Visual Studio Build Tools. Override discovery
only when needed with `LATTICE_CARGO_BIN` and `LATTICE_VCVARS`.

## Required checks

Run before submitting a pull request:

```bash
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

Remote integration tests start local SFTP, FTP, explicit FTPS, and implicit FTPS
servers on `127.0.0.1`. They must not contact external services.

## Engineering rules

1. Source files are read-only and must never be modified during scanning or
   backup.
2. Never add silent overwrite, silent delete, or silent credential persistence.
3. Keep remote transfer independent from the local copy engine.
4. Preserve resumable writes, temporary-file validation, and safe rename order.
5. Add regression tests for path handling, hashing, conflicts, snapshots, and
   protocol behavior.
6. Keep UI text and report templates functional in Chinese, English, French, Russian,
   Korean, and Arabic, including RTL behavior where applicable.
7. Do not include passwords, tokens, personal paths, or generated test reports.

## Pull request expectations

Describe the user-visible change, tests run, platform coverage, and any remaining
limitations. Update `README.md` / `README.zh-CN.md`, `CHANGELOG.md`, and third-party notices when
behavior or dependencies change.

By contributing, you agree that your contribution is licensed under
AGPL-3.0-or-later and grant Max-Zzz a perpetual, worldwide, non-exclusive,
royalty-free, irrevocable license to also distribute your contribution under
separate commercial terms. Do not submit a contribution if you cannot grant
these rights.
