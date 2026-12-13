# Changelog

Notable changes are recorded here. The project follows semantic versioning while
it remains in developer preview.

## Unreleased

- Fixed the exclusion-rule textarea and maximum-file-size input in the terminal
  theme so they use the dark terminal styling instead of light backgrounds.
- Added a CI guard that fails `npm run check` when the GitHub homepage
  `README.md` is Chinese or identical to `README.zh-CN.md`, so the Gitee
  homepage copy cannot leak back into the GitHub repository.

## 0.10.0 - 2026-12-13

- Added XXH3-64 content fingerprints across scanning, deduplication, read-back
  verification, snapshot verification, restore verification, and remote
  transfer; manifests with 16-character digests are recognized automatically by
  `HashAlgorithm::from_digest` in `src-tauri/src/models.rs`.
- Added scan exclusion rules: glob patterns, system-directory skipping, and a
  maximum file size, configurable in preferences and per run on the backup
  page (`scanner::ExcludeMatcher`).
- Added a snapshot diff panel to the Verify page: pick two snapshots and see
  added, modified, and removed files with sizes, backed by
  `src-tauri/src/diff.rs` and the `compare_snapshots` command.
- Estimated write size is now compared with each target's free space before
  copying, with an inline warning when space is tight.
- Added search, status, and date-range filters to task history.
- Added an optional custom report logo (PNG or JPG) embedded in the HTML header
  and the PDF hero. `ReportDocument.report_logo_path` is skipped during JSON
  serialization; the PDF rasterizes the logo to RGB so viewers can render it.
- Added an "start backup automatically after scanning" preference, also
  available as a checkbox next to the scan button.
- Added Vitest frontend unit tests for schedule math, settings normalization,
  and backup-time estimates (`npm run test:unit`, `src/lib/domain.test.ts`);
  `npm test` now runs the build, unit tests, and Rust suite together.
- Added ASC MHL 2.0 delivery export and verification: any complete snapshot can
  be exported from the Verify page to `ascmhl/NNNN_<job>_<time>Z.mhl` with
  per-file hashes, Appendix G directory and root hashes, and an append-only
  `ascmhl_chain.xml` carrying C4 generation IDs. Verification re-hashes every
  listed file, recomputes directory and root hashes, and cross-checks the chain
  without modifying the delivery (`src-tauri/src/mhl.rs`, commands `export_mhl`
  and `verify_mhl`). Snapshots stored with SHA-256 are re-read once and recorded
  as MD5 + XXH64 because ASC MHL 2.0 has no SHA-256 element.
- Fixed terminal-theme layout regressions: topbar controls no longer wrap onto
  multiple lines, the sidebar scrolls inside its own column instead of scrolling
  the whole window, and long navigation hints stay on one line.
- Added a Gitee mirror link in the sidebar and a Gitee updater fallback endpoint
  for users who cannot reach GitHub.
- Refreshed README screenshots for both themes and several languages, adding
  the restore and verify pages.

## 0.9.0 - 2026-12-09

- Added snapshot restore: restore a whole snapshot or selected files into a
  chosen folder with optional read-back verification and timestamp
  preservation, skipping files that already exist; pause, resume, and cancel
  are supported.
- Added snapshot verification: re-hash archived files against the manifest and
  report missing, resized, or mismatched files.
- Added system notifications for finished or failed jobs when the window is
  unfocused, a system tray icon with show/quit actions, and a quit guard that
  asks before cancelling running jobs.
- Localized common file system, network, and manifest errors into the six
  interface languages while keeping the raw error in the tooltip.
- Split the frontend into per-page chunks, capped hash concurrency at 8
  workers, and added a snapshot summary sidecar with manifest fallback for
  faster discovery.
- Rejected backup targets that are located inside a source tree and kept
  cancelled backups resumable.
- Improved accessibility labels and keyboard focus styles, and localized the
  tray menu.

## 0.8.7 - 2026-12-04

- Persisted scan and backup progress snapshots and poll them so the UI recovers
  after minimizing or switching pages.
- Disabled Windows WebView background throttling during long jobs.
- Added backup pause/resume and scan/backup cancellation; read-back
  verification is pausable as well.
- Notified when a manual update check finds no update, localized update notes by
  UI language, and made release notes bilingual.
- Kept photos at a single frame in reports and added image-specific metadata.
- Enlarged update settings text and tightened remote page typography.

## 0.8.6 - 2026-12-04

- Enabled signed automatic updates for Windows release builds, including the
  update endpoint, embedded public key, and signed update artifacts.
- Added a `latest.json` generator and documented the release workflow.
- Added a draft-release workflow that prepares release notes when a version tag
  is pushed.
- Fixed CI media tests to resolve the bundled FFmpeg runtime on all platforms.
- Fixed Linux Clippy unused-import warnings in platform-specific tests.
- Corrected README update-check descriptions and release information across all
  language versions.
- Added project growth badges to the README.

## 0.8.5 - 2026-12-04

- Changed the project license to GNU AGPL-3.0-or-later.
- Added commercial licensing information for closed-source distribution and
  deployments that cannot comply with AGPL section 13.
- Added contribution relicensing terms required for future dual licensing.
- Added explicit open-source acknowledgements, provenance limitations, and
  third-party credits to all README language pages.
- Included AGPL, commercial licensing, acknowledgements, third-party notices,
  and every bundled font license in release packages.
- Added a domestic sponsorship section, official WeChat Pay and Alipay QR codes,
  and an Afdian page placeholder.
- Added real interface screenshots for both visual themes, preferences, and
  network backup.
- Added local diagnostic-log viewing and a privacy-redacted diagnostic report
  export for GitHub issue reports.
- Added a local-data and network privacy statement.
- Added prominent development-preview warnings to the application, every README
  language, and publishing metadata.
- Fixed Clippy findings, made snapshot lock-file behavior explicit, and added
  module-level source documentation.

## 0.8.4 - 2026-12-04

- Moved the author and GitHub profile into a visible badge below the sidebar brand.
- Unified the network-location dialog with the terminal theme, including its
  instructional panels, warning note, close control, and error state.

## 0.8.3 - 2026-12-04

- Added Max-Zzz to application, Cargo, installer, license, and publishing metadata.
- Added a direct GitHub author link in the sidebar.
- Added switchable Chinese, English, French, Russian, Korean, and Arabic README pages.

## 0.8.2 - 2026-12-04

- Added signed automatic update checks with 24-hour throttling and a manual check.
- Added user-confirmed download and installation with progress and task-safety guards.
- Added environment-driven updater configuration and updater artifact generation.

## 0.8.1 - 2026-12-04

- Completed the French, Russian, Korean, and Arabic UI and report translation catalogs.
- Added parameterized locale messages, plural rules, locale-aware dates, durations,
  capacities, speeds, percentages, and progress stages.
- Kept paths, hashes, URLs, and technical identifiers LTR inside RTL layouts and
  isolates mixed numeric content to prevent reordering.
- Added automated UI and report translation coverage checks.
- Localized the native window title when switching languages.

## 0.8.0 - 2026-12-04

- Added French, Russian, Korean, and Arabic interface localization.
- Added RTL layout for the Arabic interface and Arabic HTML/Excel reports.
- Added Arabic shaping and language-specific embedded fonts for PDF reports.
- Localized all CSV report headers and added a UTF-8 BOM for spreadsheet apps.
- Standardized non-Chinese interfaces on the English translation source to avoid
  Chinese fallback text.
- Fixed Windows startup opening an extra console/shell window.
- Added upgrade and data-retention guidance in `docs/UPGRADING.md`.

## 0.7.2 - 2026-12-04

- Removed the duplicate standalone duplicate-analysis page.
- Moved duplicate-group details into the scan workflow.
- Unified navigation and typography across new pages.
- Reduced oversized titles, status text, card values, and form labels.

## 0.7.1 - 2026-12-04

- Merged duplicate analysis into the backup workspace.
- Aligned task and remote page typography with existing pages.

## 0.7.0 - 2026-12-04

- Added native SFTP, explicit FTPS, implicit FTPS, and plain FTP clients.
- Added remote upload progress, cancellation, resume, read-back verification,
  and temporary-file rename.
- Added operating-system credential storage.
- Added SSH host-key fingerprint pinning and explicit FTPS certificate options.
- Added local protocol integration tests.

## 0.6.0 - 2026-12-03

- Added immutable incremental snapshots and snapshot manifests.
- Added same-volume hard-link reuse with copy fallback.
- Added snapshot retention and deleted-file candidates.
- Added snapshot changes to reports and task templates.

## 0.5.0 - 2026-12-03

- Added task templates, schedules, missed-run catch-up, and single-run locking.

## 0.4.0 - 2026-12-03

- Added independent Chinese and English report templates.

## 0.3.0 and earlier

- Added content deduplication, multi-target copy, hash verification,
  resumable writes, media metadata, still frames, and multi-format reports.
