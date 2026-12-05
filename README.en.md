# Lattice Backup

**Local-first, verifiable, and auditable multi-destination file backup.**

Author: [Max-Zzz](https://github.com/mengmax99)

**Languages:** [简体中文](README.md) · English · [Français](README.fr.md) · [Русский](README.ru.md) · [한국어](README.ko.md) · [العربية](README.ar.md)

> [!WARNING]
> Lattice Backup is under active development and has not been fully tested.
> Bugs or data-loss risks may exist. Do not use it as your only backup; keep an
> independent copy and verify that files can be restored.

> Status: **Development Preview**. macOS and Linux still need platform-specific
> release testing.

> This page is a condensed overview. The [Chinese README](README.md) contains the
> full documentation.

## Overview

Lattice Backup is a local desktop backup application for Windows, macOS, and
Linux source builds. It focuses on content deduplication, optional cryptographic
verification, stable large-file transfers, incremental snapshots, media-aware
reports, and backups to multiple destinations.

> Windows is the primary tested platform. macOS and Linux builds are supported
> but remain experimental until they receive platform-specific release testing.

## Interface preview

[View the interface screenshots](README.md#界面预览) for both visual themes, the
preferences page, and network backup workflow.

## Highlights

- Content deduplication using size pre-filtering and MD5, SHA-1, or SHA-256.
- One-to-many backup with independent copy and verification for each target.
- Hardware-aware stream count and buffer sizing for local, removable, and network
  storage.
- Streaming large-file copy, resumable `.lattice-part` files, checkpoints every
  256 MB, and automatic retries.
- Immutable snapshots with same-volume hard-link reuse and copy fallback.
- Native SFTP, explicit FTPS, implicit FTPS, and plain FTP upload clients.
- Windows Credential Manager, macOS Keychain, or Linux Secret Service credential
  storage.
- HTML, A4 landscape PDF, Excel, JSON, and CSV reports.
- Embedded FFmpeg/FFprobe media analysis, still frames, and 5/10-frame sequences.
- Chinese, English, French, Russian, Korean, and Arabic UI and report templates.
- Built-in signed update checks; the updater endpoint is configured at
  release-build time (unconfigured builds show a notice).

## Platforms and protocols

| Platform / protocol | Status |
| --- | --- |
| Windows 10 / 11 | Primary tested release |
| macOS | Source build, experimental |
| Linux | Source build, experimental |
| SMB 2/3, UNC, mapped drives | Supported through OS mounts |
| macOS Finder mounts, Linux GVFS | Supported |
| AFP, NFS, WebDAV | Supported through OS mounts |
| SFTP | Native client with resume and read-back verification |
| FTPS explicit / implicit | Native client with certificate validation |
| FTP | Native client; unencrypted and marked insecure |
| Baidu, Quark, 115, Aliyun Drive | Supported through local sync folders; no official OAuth integration |

## Build and run

Requirements:

- Node.js 20+
- Rust stable
- Tauri 2 platform dependencies
- Windows: Visual Studio C++ Build Tools and WebView2
- macOS: Xcode Command Line Tools
- Linux: WebKitGTK 4.1 and other Tauri dependencies

```bash
npm ci
npm run prepare:media
npm run app
```

Build release packages with `scripts/build.ps1`, `scripts/build-macos.sh`, or
`scripts/build-linux.sh`.

## Releases and updates

- Windows installers (NSIS and MSI), their `.sig` signature files, the
  `latest.json` update manifest, and SHA-256 checksums are published on
  [GitHub Releases](https://github.com/mengmax99/lattice-backup/releases).
- 0.8.5 and earlier do not include an update endpoint. Install 0.8.6 or later
  once manually; later versions can update from inside the application.
- Update checks run at most once a day, show a prompt, and require explicit user
  confirmation before downloading or installing. Updates are rejected unless
  they match the embedded signing key.

## Security and data safety

- The application runs locally and contains no telemetry.
- Scanning only reads source files.
- Unknown conflicts are never overwritten automatically.
- Remote passwords are never stored in settings, templates, or logs.
- Update packages must pass the configured signature verification.
- Users must confirm before an update is downloaded or installed.

See [UPDATES.md](docs/UPDATES.md), [UPGRADING.md](docs/UPGRADING.md), and
[SECURITY.md](SECURITY.md) for operational details. See [PRIVACY.md](PRIVACY.md)
for data handling and [DIAGNOSTICS.md](docs/DIAGNOSTICS.md) for troubleshooting.

## Known limitations

- macOS and Linux source builds remain experimental until they receive
  platform-specific release testing.
- Native remote clients currently use password authentication; SSH private-key
  authentication is not implemented.
- Cloud drives are accessed through their local sync folders; no official OAuth
  integrations are provided.
- Scheduled tasks require the application to be running; no background service
  is installed.
- Hard-link reuse only applies on file systems that support hard links;
  otherwise files are copied in full.
- Every task scans the source tree again; there is no cross-task metadata index.
- Not a system-image, bare-metal restore, or database-consistent backup tool,
  and there is no iPhone/iPad system-level backup.

## Open-source credits

This project does not claim authorship of third-party code. It builds on Tauri,
React, Rust, and other public open-source projects. The vendored `genpdf` source,
FFmpeg/FFprobe, bundled fonts, dependencies, authors, and licenses are credited in
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Sponsorship

Voluntary sponsorship helps fund development and cross-platform testing. WeChat
Pay and Alipay QR codes, the future Afdian page, and safety guidance are
available in [SPONSOR.md](SPONSOR.md). Sponsorship does not grant a commercial
license.

## Project growth

[![Star History Chart](https://api.star-history.com/svg?repos=mengmax99/lattice-backup&type=Date)](https://star-history.com/#mengmax99/lattice-backup&Date)

![GitHub stars](https://img.shields.io/github/stars/mengmax99/lattice-backup)
![GitHub forks](https://img.shields.io/github/forks/mengmax99/lattice-backup)
![GitHub issues](https://img.shields.io/github/issues/mengmax99/lattice-backup)

## License

AGPL-3.0-or-later. Organizations that cannot comply with the AGPL can request a
[commercial license](COMMERCIAL_LICENSE.md). Bundled FFmpeg and font obligations
are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
