# Lattice Backup

**Local-first, verifiable, and auditable multi-destination file backup.**

Author: [Max-Zzz](https://github.com/mengmax99)

**Languages:** [简体中文](README.zh-CN.md) · English · [Français](README.fr.md) · [Русский](README.ru.md) · [한국어](README.ko.md) · [العربية](README.ar.md)

![Version](https://img.shields.io/badge/version-0.10.0-0b9073)
![Status](https://img.shields.io/badge/status-active%20development-e05d7b)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-3476e8)
[![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-7764d9)](LICENSE)
[![Sponsor](https://img.shields.io/badge/sponsor-support%20development-e05d7b)](SPONSOR.md)

**China mirror:** [Gitee](https://gitee.com/max-zzz99/lattice-backup) — code, installers, and release notes are mirrored there for faster downloads in mainland China, and the in-app updater falls back to it automatically.

Lattice Backup is a local backup tool built with Rust, Tauri, and React. It is designed around the problems photographers, video editors, media archivists, and NAS users care about: **duplicate detection, multi-destination writes, integrity verification, long-task stability, and deliverable backup reports.**

> [!WARNING]
> Lattice Backup is under active development and **has not been fully tested; bugs or data-corruption risks may exist**.
> Do not use it as your only backup. Always keep at least one independent copy, and verify that backup files can actually be read and restored.

> Current status: **Development Preview**. Automated tests and Windows smoke tests cannot prove that every hardware, network, file-system, and failure scenario is safe. macOS and Linux still require platform-specific release validation.

---

## Interface preview

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-lattice.jpg"><img src="docs/screenshots/overview-lattice.jpg" alt="Lattice theme: Chinese overview screen"></a><br>
      <sub>Chinese UI · Lattice theme overview</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-terminal.jpg"><img src="docs/screenshots/overview-terminal.jpg" alt="Terminal theme: Chinese overview screen"></a><br>
      <sub>Chinese UI · Terminal theme overview</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/backup-lattice.jpg"><img src="docs/screenshots/backup-lattice.jpg" alt="New backup: source folders, multiple destinations, and content policy"></a><br>
      <sub>New backup · sources, destinations, and content policy</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/restore-lattice.jpg"><img src="docs/screenshots/restore-lattice.jpg" alt="Restore: reconstruct files from a snapshot manifest"></a><br>
      <sub>Restore · reconstruct files from a snapshot manifest</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/verify-lattice.jpg"><img src="docs/screenshots/verify-lattice.jpg" alt="Verify: recompute content fingerprints and re-check snapshot integrity"></a><br>
      <sub>Verify · recompute fingerprints and re-check integrity</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/backup-en-terminal.jpg"><img src="docs/screenshots/backup-en-terminal.jpg" alt="English UI, Terminal theme: new backup screen"></a><br>
      <sub>English UI · Terminal theme</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-en-lattice.jpg"><img src="docs/screenshots/overview-en-lattice.jpg" alt="English UI, Lattice theme: overview screen"></a><br>
      <sub>English UI · Lattice theme</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/preferences-ar-lattice.jpg"><img src="docs/screenshots/preferences-ar-lattice.jpg" alt="Arabic right-to-left preferences screen"></a><br>
      <sub>العربية · right-to-left (RTL) preferences</sub>
    </td>
  </tr>
</table>

<details>
  <summary>More screenshots: preferences (six languages, two themes)</summary>
  <p align="center">
    <a href="docs/screenshots/preferences-lattice.jpg"><img src="docs/screenshots/preferences-lattice.jpg" width="85%" alt="Preferences: interface language, visual theme, and task notifications"></a>
  </p>
</details>

## Why Lattice

Plain copy tools move files from A to B but rarely answer these questions:

- Are two files really identical in content?
- Is the destination byte-for-byte identical to the source?
- Did every disk, NAS, and sync folder finish writing?
- What format are the video and audio files, and did cover or still-frame generation succeed?
- After a long copy is interrupted, can it resume instead of starting over?
- Can the final result be delivered as a printable, auditable report?

Lattice Backup is designed around these questions instead of being another feature-heavy file browser.

## Core capabilities

### Content deduplication

- Recursive scanning of multiple directories.
- Size pre-filtering first, then full-content hash comparison.
- MD5, SHA-1, SHA-256, and XXH3-64 support.
- Optional scan exclusions: glob patterns (`*.tmp`, `node_modules`), system-directory skipping, and a maximum file size.
- Optionally skip duplicate content, or keep every duplicate path.
- Scanning only reads source files; nothing is moved, renamed, or deleted.

### Multi-destination backup

- Choose multiple local, external, or mounted network directories in one run.
- Every destination is copied and verified independently.
- The planned write size is compared with each target's free space before copying, and the page warns when space is tight.
- A preference can start the backup and verification automatically when a scan finishes, removing the extra confirmation click.
- Concurrency and buffer size are chosen automatically from the destination type.
- Per-destination statistics: bytes written, files verified, failures, average speed, and elapsed time.

### Task templates and schedules

- Save frequently used source folders, destinations, hash algorithm, video still-frame mode, and report language.
- Manual-only, daily, or weekly schedules.
- Scheduled runs reuse the same scan, copy, verify, and report engine; there is no second copy pipeline.
- Manual and scheduled tasks share a run lock, so two copy jobs never start at the same time.
- Closing the main window keeps the app in the system tray by default so scheduled tasks keep running; preferences can switch to quit-on-close, and the tray menu can quit the app completely.
- When a task finishes while the window is in the background, a system notification is sent; notifications can be disabled in preferences.
- Every scheduled execution is written to normal task history, with the last completion time and the next run time preserved.

### Incremental snapshots

- Every successful run goes into its own snapshot directory that later runs never overwrite.
- Each snapshot contains a `.lattice-snapshot.json` manifest recording the snapshot id, source roots, relative paths, sizes, content fingerprints, and media information.
- The same source set automatically finds its previous complete snapshot as the comparison baseline.
- On same-volume local targets, unchanged files are hard-linked to avoid rewriting data.
- New files and files whose content changed are written in full; a content change at an unchanged path is flagged as "modified".
- Network targets, or file systems without hard-link support, automatically fall back to full copies.
- Old snapshots are kept by default. Cleanup only happens when the user explicitly enables a retention policy and sets a count.
- HTML, PDF, Excel, JSON, and CSV reports record added, modified, reused, hard-linked, copy-fallback, and deletion-candidate files.
- Unfinished tasks keep their work directory and checkpoint files, so the next run can resume where it stopped.

### Restore from snapshots

- "Restore" can scan a backup target, a snapshot directory, or a `.lattice-snapshot.json` manifest file directly.
- Lists every complete snapshot across all source sets, newest first.
- Restores the whole snapshot by default, or lets you search, page through, and select individual files from the manifest.
- Restores into a directory you choose while keeping the snapshot's internal structure; original absolute paths are never written back.
- Files that already exist at the destination are skipped and listed in the result — existing data is never overwritten.
- Optional per-file read-back verification and restoration of the original modification times.
- Pause, resume, and cancel are supported; cancelling keeps completed files and leaves no temporary files behind.
- Restore history is not stored, and neither the sources nor the snapshot itself are modified.

### Snapshot integrity verification

- "Verify" can scan a backup target, a snapshot directory, or a `.lattice-snapshot.json` manifest.
- Recomputes the content hash of every file in the snapshot read-only and compares it against the manifest; the snapshot is never modified.
- Covers legacy MD5, SHA-1, and SHA-256 manifests; new backups can use SHA-256 or XXH3-64.
- Exports any complete snapshot as ASC MHL 2.0 (`ascmhl/NNNN_*.mhl` plus `ascmhl_chain.xml`), with per-file hashes, directory hashes, and root hashes for film and TV deliveries.
- Verifies ASC MHL deliveries from Lattice or other tools: per-file comparison, recomputed directory and root hashes, and the C4 fingerprint recorded in the chain. Pick a snapshot on the Verify page to export, or choose any `.mhl` file to verify.
- When a snapshot uses SHA-256, the export re-reads files and records MD5 and XXH64 instead (ASC MHL 2.0 has no SHA-256 element).
- Compares any two snapshots of the same target and lists added, modified, and removed files with sizes before you restore.
- Shows file and byte progress, live speed, and estimated remaining time; supports pause, resume, and cancel.
- Problems are grouped as missing file, size mismatch, hash mismatch, unreadable, unsafe path, or unknown algorithm.
- Verify results are not written to task history, and corrupted files are never auto-repaired or replaced.

### Native remote transfer

- Standalone SFTP client — no OS mounts and no external `sftp` binary.
- Standalone FTP/FTPS client supporting plain FTP, explicit TLS, and implicit TLS.
- Plain FTP is clearly marked as an insecure protocol in the UI.
- Uploads first go to a remote `.lattice-part` temporary file and can resume based on the remote file size.
- Read-back verification with MD5, SHA-1, or SHA-256; the temporary file is renamed to its final name only after verification passes.
- Existing remote files are not overwritten by default; the remote hash can be compared first and identical content reused, or the user can explicitly allow overwriting.
- Connection profiles are stored without secrets; passwords go only to Windows Credential Manager, macOS Keychain, or Linux Secret Service.
- SFTP supports pinned SHA-256 host-key fingerprints, so unknown servers are never accepted silently.
- FTPS validates the system trust chain by default; accepting invalid certificates requires a separate opt-in and keeps showing a risk warning.

### Long-transfer stability

- Large files are streamed in chunks and never loaded into memory at once.
- Checkpoint information is written every 256 MB.
- Interrupted runs keep their `.lattice-part` file and resume where they stopped.
- Up to 3 automatic retries per file.
- A temporary file is renamed to its final name only after a successful write and the optional verification pass.
- An existing file with the same name but different content is recorded as a conflict instead of being overwritten.

### Integrity verification

- Post-copy verification can be disabled to shorten runs.
- Choose MD5, SHA-1, SHA-256, or XXH3-64.
- With verification enabled, the destination file is read back and its full content hash is compared.
- SHA-256 is recommended for important archives; XXH3-64 is fastest for very large files.

### Media metadata and still frames

- FFmpeg/FFprobe are bundled; no user-installed media tooling is required.
- Reads video, audio, and image format, tracks, duration, resolution, codec, bit rate, and tags.
- Single-frame, 5-frame, and 10-frame still sequences.
- Multi-frame modes pick a random start within the effective duration and capture a continuous run of frames.
- HTML and PDF reports use the full thumbnail grid without cropping.
- Excel and CSV reports list frame-sequence files.

### Complete reports

Five report formats are generated for every destination:

- `HTML` — for viewing in a browser.
- `PDF` — A4 landscape, for printing and archiving.
- `Excel` — for filtering and secondary analysis.
- `JSON` — for automation.
- `CSV` — for importing into other tools.

Reports include content fingerprints, snapshot comparison, added/modified/reused/deletion-candidate files, conflicts, failures, retries, resumptions, speeds, and media information. Both the application UI and the report templates support Chinese, English, French, Russian, Korean, and Arabic, selected independently.

- An optional custom logo (PNG or JPG) is embedded in the HTML header and the PDF hero.
- Task history can be searched by report ID, target path, or snapshot, and filtered by completion status and the last 7 or 30 days.

## Interface

- UI languages: Chinese, English, French, Russian, Korean, and Arabic.
- Six report languages covering HTML, PDF, Excel, CSV, and JSON.
- The Arabic UI and HTML/Excel reports use right-to-left layout; paths and content fingerprints stay left-to-right.
- Scan, copy, and remote-upload progress show the phase, file count, bytes, speed, percentage, and estimated remaining time in the current language.
- File, destination, task, and duration counts use local plural rules and number formats; paths, hashes, and network addresses stay LTR.
- `Lattice` layered color theme.
- `Terminal` theme: black background, phosphor green, monospace font, green wireframes, and CRT scan lines.
- Algorithm selection, current hash, backup destinations, and report access are grouped together.
- Task history and media options each have their own section.

## Platforms and protocols

| Platform / protocol | Status |
| --- | --- |
| Windows 10 / 11 | Primary release platform, tested |
| macOS | Source build, experimental |
| Linux | Source build, experimental |
| SMB 2/3, Windows UNC, mapped drives | Supported |
| macOS Finder mounts, Linux GVFS | Supported |
| AFP / NFS / WebDAV | Supported through OS mounts |
| SFTP | Native client with password credentials, resumable uploads, and remote read-back verification |
| FTPS explicit TLS | Native client with certificate validation, resume, and read-back verification |
| FTPS implicit TLS | Native client with certificate validation, resume, and read-back verification |
| FTP | Native client; the protocol is unencrypted and clearly marked as insecure in the UI |
| Baidu Netdisk / Quark / 115 / Aliyun Drive | Usable through the client's local sync folder; no official OAuth integration yet |

Cloud-drive and remote protocols never use unofficial private APIs. Direct official API integration requires, in order: an open-platform application, app review, OAuth authorization, and token refresh.

## Upgrading

Development builds without a configured update manifest are upgraded by installing over the previous version. With the Windows installer, a macOS app replacement, or a Linux package upgrade, UI settings, task templates, and history are usually preserved as long as the application identifier `com.lattice.backup` stays the same; backup destinations, snapshots, and reports live in folders you chose and are never deleted by an application upgrade.

Before upgrading, wait for running tasks to finish or cancel them, and keep the previous installer in case you need to roll back. Full instructions are in [docs/UPGRADING.md](docs/UPGRADING.md). Do not tick "delete application data" during uninstall unless you are sure you no longer need local task templates and history.

Versions 0.8.5 and earlier have no built-in update endpoint, so 0.8.6 or later must be installed manually once; later versions can update from inside the application. Installers are also published on [Gitee Releases](https://gitee.com/max-zzz99/lattice-backup/releases) for users in mainland China. Release builds with an updater configuration check for new versions at most once a day. Downloading and installing always require user confirmation, and updates are never installed while a scan, backup, or upload is running. The in-app updater tries the GitHub manifest first and automatically falls back to the Gitee mirror when GitHub is unreachable. Development builds without an update server show "update server not configured". Release configuration is documented in [docs/UPDATES.md](docs/UPDATES.md).

## Data safety principles

- Runs locally; never uploads files; contains no telemetry.
- Scanning only reads source files.
- Backups never modify, move, or delete source files.
- Unknown conflicts are never overwritten automatically.
- Network credentials are managed by the operating system; the app never stores passwords itself.
- Reports are saved to a `.lattice-reports` directory in each destination.
- Disabling post-copy verification speeds things up but cannot detect corruption where size matches and content differs.

This is not a system-imaging or bare-metal restore tool. The default goal is file-content backup; ACLs, extended attributes, system state, and special-file metadata are not covered by the current full-backup promise.

## Large-file stability test

The project includes a manual large-file stress test where you can choose the file size and target disk. It creates its own temporary directories and deletes the source file, destination copy, and intermediate files when finished.

| File size | Scan time | Copy + read-back verify | Effective throughput | Result |
|---|---:|---:|---:|---|
| 1 GB | 6.23 s | 10.64 s | 96.22 MB/s | Pass |
| 10 GB | 1 min 19 s | 1 min 49 s | 93.83 MB/s | Pass |
| 100 GB | 8 min 42 s | 29 min 41 s | 57.51 MB/s | Pass |

The figures above come from a Windows test machine and are for stability reference only; they do not represent every hardware configuration. During the 100 GB run the process stayed at about 14 MB of memory, confirming streaming behavior.

PowerShell example:

```powershell
$env:LATTICE_STRESS_ROOT = Join-Path $env:TEMP "lattice-transfer-stress"
$env:LATTICE_STRESS_SIZE_GB = "10"

cargo test --release --manifest-path src-tauri/Cargo.toml `
  manual_large_file_stability -- --ignored --nocapture
```

The test performs an extra source/destination hash recomputation by default. For very large files you can skip it with:

```powershell
$env:LATTICE_STRESS_SKIP_REHASH = "1"
```

This skips the additional third read pass, while the application's own post-copy SHA-256 read-back verification still runs.

## Quick start

### Windows installers

[GitHub Releases](https://github.com/mengmax99/lattice-backup/releases) and [Gitee Releases](https://gitee.com/max-zzz99/lattice-backup/releases) both provide:

- NSIS installers (`.exe`).
- MSI installers (`.msi`), one for each installer wizard language: `zh-CN` and `en-US`.
- A separate `.sig` signature file for every installer; the in-app updater verifies the source before downloading and installing.
- `latest.json`: the update manifest with the latest version, bilingual release notes, and installer download URLs.
- `checksums.txt`: SHA-256 checksums for all installers above.

The current development build requires Windows 10/11 x64.

### Run from source

Prerequisites:

- Node.js 20+
- Rust stable
- The platform dependencies for Tauri 2
- Windows: Visual Studio C++ Build Tools and WebView2
- macOS: Xcode Command Line Tools
- Linux: WebKitGTK 4.1 and the other Tauri system dependencies

```bash
# GitHub
git clone https://github.com/mengmax99/lattice-backup.git
# or the Gitee mirror
git clone https://gitee.com/max-zzz99/lattice-backup.git
cd lattice-backup
npm ci
npm run prepare:media
npm run app
```

### Build release packages

```bash
npm ci
npm run prepare:media
npm run build
npm run tauri build
```

Windows requires the MSVC toolchain; you can also run `scripts/build.ps1` directly. On macOS and Linux, run `scripts/build-macos.sh` and `scripts/build-linux.sh`. Before official distribution, macOS still needs Developer ID signing and notarization, and Windows is recommended to be code-signed.

## Testing

```bash
npm run build
npm run test:unit
cargo test --manifest-path src-tauri/Cargo.toml
```

`npm run test:unit` runs the Vitest suite over pure frontend logic (schedule math, settings normalization, and backup-time estimates); `npm test` runs the build, the unit tests, and the Rust suite together.

The regular suite covers:

- Content hashing and deduplication, including XXH3-64 and legacy MD5/SHA-1 manifests.
- Scan exclusion rules (glob patterns, system directories, and the maximum file size).
- Multi-destination copy.
- SHA-256 read-back verification.
- Resumable transfers.
- Mapped-drive and UNC path classification.
- Audio/video metadata.
- Single-frame and multi-frame reports.
- Custom report logo embedding in HTML and PDF.
- HTML, PDF, Excel, JSON, and CSV report generation.
- Snapshot comparison between two manifests.
- ASC MHL 2.0 export and verification, including C4 encoding, Appendix G directory hashes checked against the official reference implementation, tamper detection, second-generation actions, and chain checks.
- Snapshot discovery and restore: whole/selected restore, skipping existing files, post-copy verification, timestamp restoration, and cancellation.
- Frontend schedule, normalization, and estimation logic (Vitest).

The large-file stress test is marked `ignored` so it never slows down regular CI; run it explicitly.

## Project structure

```text
.
├─ src/                         React UI, six languages, two themes
├─ src/lib/domain.test.ts       Vitest tests for schedules, settings, and estimates
├─ src-tauri/
│  ├─ src/                      Scan, copy, verify, media, and report backend
│  ├─ src/diff.rs               Read-only snapshot comparison for the Verify page
│  ├─ src/mhl.rs                ASC MHL 2.0 export and delivery verification
│  ├─ resources/                Fonts, FFmpeg/FFprobe, and licenses
│  └─ tauri.conf.json           Tauri packaging configuration
├─ vendor/genpdf/               PDF layout dependency
├─ docs/                        Architecture, open-source release, and cloud integration docs
├─ scripts/                     Portable dev, media preparation, and build scripts
└─ package.json
```

## Known limitations

- macOS and Linux have not reached the test coverage of the Windows release.
- Native remote clients currently use password authentication; SSH private-key authentication is not implemented yet.
- Cloud drives are not yet integrated through official OAuth APIs.
- Scheduled tasks require the application to keep running; no persistent system service is installed.
- Hard-link reuse only works on file systems that support hard links; otherwise files are copied in full.
- Every run still scans the source tree completely; there is no fast cross-task metadata index cache yet.
- No iPhone/iPad system-level backup.
- Restore works per file: empty directories, ACLs, and extended attributes are not recreated.
- Not a system-imaging, bare-metal restore, or database-consistent backup tool.

## Roadmap

- Authenticode code signing for Windows installers.
- SSH private-key authentication and concurrency tuning for the native remote clients.
- Official cloud-drive OAuth integrations.
- Cross-task incremental index caching.
- Stronger handling of special-file metadata.

Development and testing resources are currently focused on the Windows release. macOS and Linux release builds, Developer ID signing, and notarization are not planned for now.

## Contributing

Report issues, reproduction steps, and stability test results on [GitHub Issues](https://github.com/mengmax99/lattice-backup/issues) or [Gitee Issues](https://gitee.com/max-zzz99/lattice-backup/issues).

When submitting a pull request, please follow these rules:

1. Do not break the read-only principle for source files.
2. Do not introduce silent overwrites or silent deletions.
3. New path, copy, or verification logic must come with regression tests.
4. Do not commit network passwords, access tokens, personal paths, or unredacted logs.
5. Run the frontend build and Rust tests before submitting.
6. Third-party components must keep their licenses and attribution.

## Open-source principles

- Local-first.
- No telemetry.
- Users can verify every successfully written file.
- Migrations, conflicts, and failures must be plainly visible.
- Licenses and third-party provenance must be transparent.
- No unofficial APIs pretending to be official cloud-drive integrations.

## Open-source components and credits

Not all code in this project was written from scratch by the project author. The application builds on the open-source Tauri, React, and Rust ecosystems and includes public third-party code; copyrights for those components belong to their respective authors.

The bundled `vendor/genpdf` comes from **genpdf 0.2.0** by Robin Krahl and contributors, under the Apache-2.0 or MIT license. Media features use FFmpeg/FFprobe, and PDF fonts use open-source families including Noto Sans, Vazirmatn, and Nanum Gothic.

Full provenance, authors, licenses, and acknowledgements are listed in [`ACKNOWLEDGEMENTS.md`](ACKNOWLEDGEMENTS.md) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## License

Lattice Backup is released under **GNU AGPL v3.0 or later**; the full text is in [`LICENSE`](LICENSE). If a modified version is offered to users over a network, the corresponding source code must be provided to those users under AGPL section 13.

Organizations that cannot comply with the AGPL and need closed-source commercial distribution can request a separate [commercial license](COMMERCIAL_LICENSE.md). Third-party components and distribution obligations are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

The `ffmpeg-static` build bundled with current release packages enables GPL components and keeps its original GPL terms; the project itself is AGPL-3.0-or-later, and the two can be distributed together.

AGPL applies regardless of where the code is hosted. Whether published on GitHub, Gitee, or your own server, the project stays under the AGPL as long as the full license, source code, and attribution are preserved; Gitee's platform terms do not replace the project's open-source license.

## Sponsorship and support

If Lattice Backup helps you, you can voluntarily sponsor its continued development and cross-platform testing. Sponsorship does not purchase a commercial license or priority support; commercial licensing is handled by a separate written agreement.

<p align="center">
  <img src="assets/sponsor/wechat-pay-qr.jpg" width="170" alt="WeChat Pay sponsorship QR code">
  &nbsp;&nbsp;&nbsp;
  <img src="assets/sponsor/alipay-qr.jpg" width="170" alt="Alipay sponsorship QR code">
  &nbsp;&nbsp;&nbsp;
  <img src="assets/sponsor/afdian-qr.jpg" width="170" alt="Afdian sponsorship QR code">
</p>

You can also sponsor through [Afdian](https://afdian.com/u/06824dcc238011ef917852540025c377). Full details, QR codes for each platform, and payment safety notes are in [`SPONSOR.md`](SPONSOR.md).

When distributing binary packages, you must also include:

- The root `LICENSE`
- `THIRD_PARTY_NOTICES.md`
- All FFmpeg, FFprobe, and font licenses under `src-tauri/resources/licenses/`
- Instructions for obtaining the source code of the FFmpeg build being distributed

## Community and security

- [Contributing guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Privacy statement](PRIVACY.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Open-source credits](ACKNOWLEDGEMENTS.md)
- [Sponsorship and support](SPONSOR.md)
- [Code provenance and quality audit](docs/CODE_AUDIT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Diagnostic logs and issue reporting](docs/DIAGNOSTICS.md)
- [Open-source release checklist](docs/OPEN_SOURCE_RELEASE.md)
- [Changelog](CHANGELOG.md)
