# Open-Source Release Guide

This file contains copy-ready metadata and a final checklist for publishing the
repository and a GitHub release.

Project author: **Max-Zzz**

GitHub: <https://github.com/mengmax99>

## Repository description

> Development-preview, local-first backup for Windows, macOS, and Linux, with
> deduplication, native SFTP/FTP/FTPS, media-aware reports, and recoverable
> transfer workflows. Not yet fully tested; keep an independent backup.

## Suggested GitHub topics

`backup`, `backup-software`, `rust`, `tauri`, `react`, `deduplication`,
`integrity-check`, `sha256`, `incremental-backup`, `sftp`, `ftps`, `ftp`, `nas`,
`cross-platform`, `local-first`

## Initial release title

`Lattice Backup 0.8.5 - AGPLv3 and commercial licensing`

## Initial release summary

```markdown
Lattice Backup is a local-first backup application for Windows, macOS, and Linux
source builds. It combines duplicate detection, content-fingerprint verification,
multi-destination writes, immutable incremental snapshots, media-aware reports,
task scheduling, and native SFTP/FTP/FTPS uploads.

Highlights:
- MD5, SHA-1, and SHA-256 content verification
- Resumable large-file writes and safe temporary-file rename
- Immutable snapshots with hard-link reuse and explicit retention
- HTML, A4 landscape PDF, Excel, JSON, and CSV reports
- Chinese, English, French, Russian, Korean, and Arabic UI and report templates
- Right-to-left Arabic UI and HTML/Excel report layout
- Native SFTP, explicit FTPS, implicit FTPS, and plain FTP clients
- System credential-vault storage for remote passwords
```

Detailed release copy is available in `docs/releases/v0.8.5.md`.

## Before publishing

1. Publish under the `mengmax99` GitHub account and replace
   `<your-repository-url>` with the published clone URL.
2. Enable GitHub private vulnerability reporting.
3. Enable branch protection for `main`.
4. Confirm AGPL-3.0-or-later, commercial licensing contact details, and FFmpeg
   redistribution obligations.
5. Confirm `ACKNOWLEDGEMENTS.md` credits vendored code, dependencies, media
   tools, and fonts without claiming third-party work as original.
6. When mirroring to Gitee, publish the same `LICENSE` and legal files; the
   hosting platform does not change the project license.
7. Run `npm ci`, `npm run build`, and the Rust test suite on all target platforms.
8. Build and smoke-test release artifacts without committing them.
9. Verify no credentials, user paths, test reports, or generated runtimes are
   staged.
10. Review release notes and known limitations.

## Do not claim

- System-image or bare-metal restore support.
- iPhone/iPad system-level backup.
- Official cloud-drive OAuth integrations.
- SSH private-key authentication.
- Production-level macOS or Linux validation before those platforms are tested.
