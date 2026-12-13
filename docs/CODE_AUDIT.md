# Code Provenance and Quality Audit

Audit date: 2026-12-04. Metrics refreshed: 2026-12-13.

## Scope

This audit covers the application-owned source under `src/`, `src-tauri/src/`,
and `scripts/`, plus the dependency and attribution records in
`package.json`, `src-tauri/Cargo.toml`, both lock files, and
`THIRD_PARTY_NOTICES.md`.

## Provenance findings

1. `vendor/genpdf` is third-party source code, not original Lattice Backup code.
   It contains genpdf 0.2.0 by Robin Krahl and contributors, including the
   upstream SPDX copyright and license notices. It is used under Apache-2.0 or
   MIT.
2. FFmpeg/FFprobe binaries, bundled fonts, and npm/Cargo dependencies are
   third-party work. Their licenses are recorded in
   `THIRD_PARTY_NOTICES.md`, `package-lock.json`, and
   `src-tauri/Cargo.lock`.
3. No application-owned source file contains an external copyright header, a
   "copied from" marker, or a source URL claiming another project as its origin.
   This is only a local marker scan; it cannot prove universal originality.
4. The repository does not yet have commit history. A complete provenance review
   would require the source of any externally pasted code and a similarity check
   against public code repositories.

An internal copy/paste scan using `jscpd` at a 150-token threshold analyzed 18
project source files and approximately 24,528 lines. It found no duplicated
blocks in the application-owned TypeScript, TSX, Rust, or CSS source. This result
detects internal repetition, not similarity to every public repository.

No statement in the project should be interpreted as claiming authorship of
third-party code. Missing attribution should be reported with the file path and
original source so it can be corrected.

## Automated quality checks

The release quality gate covers:

```bash
npm run check
npm run test:unit
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

Current status:

- TypeScript strict compilation and Vite production build: passed.
- UI translation coverage: 535 source strings and 589 translated messages.
- Report translation coverage: 183 strings.
- Rust formatting: passed.
- Clippy with warnings denied: passed.
- Rust tests: 80 passed, 0 failed, 1 manual large-file stress test ignored.
- Frontend unit tests: 17 passed (Vitest, `src/lib/domain.test.ts`).

The automated suite covers deduplication with MD5, SHA-1, SHA-256, and XXH3-64;
scan exclusion rules; multi-target copy and verification; optional verification
skipping; partial-file resume; incremental snapshots, hard-link reuse, fallback,
and retention; snapshot comparison between manifests; ASC MHL 2.0 C4 encoding,
Appendix G directory hashes validated against the official reference
implementation, export/verify roundtrips, tamper, missing-file, unsafe-path,
second-generation `verified`/`failed` actions, chain C4 checks, and
latest-generation resolution; media metadata and frame reports; custom report
logo embedding; all report formats and languages; local SFTP, FTP, explicit
FTPS, and implicit FTPS transfers; and system credential storage.

## Maintainability assessment

Strengths:

- TypeScript uses `strict` mode.
- Rust code passes formatting and Clippy with warnings treated as errors.
- Core invariants and trust boundaries are documented in
  `docs/ARCHITECTURE.md`.
- Protocol, snapshot, media, report, and credential behavior has regression
  tests.
- Dependencies and redistributed assets have an explicit license inventory.

Known debt:

- `src/App.tsx`, `src/styles.css`, `src-tauri/src/report.rs`,
  `src-tauri/src/backup.rs`, and `src-tauri/src/remote.rs` are large.
- The UI has limited inline architectural comments. Component and function names
  are descriptive, but splitting the main window into feature modules would
  improve navigation and review.
- The one-argument-per-input copy function contains eight parameters. It is
  locally allowed with a lint annotation because changing the signature during a
  release-stability pass would add unnecessary risk.
- Cross-platform release validation remains uneven: Windows is the primary
  tested target, while macOS and Linux still require their own release testing.
- GUI interaction and OS-specific network mount dialogs are not fully covered by
  automated end-to-end tests.

## Redistribution and hosting

The AGPL license applies independently of the source-hosting provider. A public
Gitee mirror should include `LICENSE`, `COMMERCIAL_LICENSE.md`,
`ACKNOWLEDGEMENTS.md`, `THIRD_PARTY_NOTICES.md`, source code corresponding to
published binaries, and the bundled license texts. Gitee site terms govern the
hosting service but do not replace the project's copyright license.
