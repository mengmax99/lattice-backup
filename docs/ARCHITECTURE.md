# Architecture

Lattice Backup is split into independent layers so that new transports and
report formats do not change the local copy invariants.

```text
React UI
  ├─ local backup workflow
  ├─ restore workflow
  ├─ verify workflow
  ├─ task scheduler
  └─ native remote workflow
          │
          ▼
Tauri commands
  ├─ scanner ─────────────► content records and fingerprints (MD5/SHA-1/SHA-256/XXH3-64)
  ├─ backup ──────────────► local/network-mounted copy engine
  │    └─ snapshots ──────► immutable manifests and reuse decisions
  ├─ restore ─────────────► snapshot discovery and verified extraction
  ├─ verify ──────────────► read-only re-hash against snapshot manifests
  ├─ diff ────────────────► read-only comparison of two snapshot manifests
  ├─ mhl ─────────────────► ASC MHL 2.0 delivery export and verification
  ├─ report ──────────────► HTML / PDF / XLSX / JSON / CSV
  └─ remote ──────────────► SFTP / FTPS / FTP upload engine
```

## Local backup invariants

- Scanning reads source files and never mutates them.
- Scan exclusions (`scanner::ExcludeMatcher`) only filter enumeration: glob
  patterns match relative paths and file names, system directories are skipped,
  and oversized files are ignored; nothing is deleted from the source.
- A `HashAlgorithm` of XXH3-64 produces a 16-character digest; verify and
  restore infer the algorithm from the digest length, so mixed manifests work.
- Files are copied through temporary names or `.lattice-part` files.
- Existing files are only accepted after size and, when enabled, hash checks.
- A final target name is created only after the temporary copy is complete.
- Snapshot directories are unique and are not overwritten by later runs.
- Unchanged local snapshot files prefer same-volume hard links.
- A failed hard link falls back to a full copy.
- Old snapshots are retained unless the user explicitly enables retention.

## Restore invariants

- Restore reads completed snapshot manifests and never modifies snapshots.
- Manifest paths are relative and rejected if they contain traversal, absolute
  prefixes, drive or UNC prefixes, or Windows-reserved characters.
- The canonical source file must stay inside the snapshot directory.
- Files are copied into a temporary `.lattice-restore-*.part` name, optionally
  hashed, then published without replacing an existing destination file.
- An existing destination is skipped and reported; it is never overwritten.
- Cancelling keeps completed files and removes an unfinished temporary file.
- Restoring into a snapshot directory or a backup snapshot group is refused.

## Verification invariants

- Verification opens snapshot files read-only and never modifies the snapshot.
- Every file is re-hashed and compared with the digest stored in the manifest.
- Manifest paths pass the same traversal and reserved-name validation as restore.
- MD5 and SHA-1 digests are accepted for old snapshots; SHA-256 is the default
  for new backups, and XXH3-64 is available for very large files.
- Pause and cancel state is checked between hash buffers, so large files stop
  promptly without leaving partial output.
- Missing, resized, unreadable, unsafe, or unknown-digest files are reported
  with a typed issue instead of aborting the whole run.

## Snapshot comparison invariants

- `diff::compare_manifests` reads two `SnapshotManifest` values from the shared
  cache and never touches snapshot files.
- Files are keyed by relative backup path; a file counts as modified when its
  digest or size differs. Removed and added files are derived from the key set.
- Preview lists are capped at 500 entries per kind while counts and byte
  totals always cover the full diff.
- Comparing different scopes or incomplete manifests returns warnings instead
  of blocking the result.

## ASC MHL invariants

- Exports read snapshot files and write only inside `<snapshot>/ascmhl/`; the
  snapshot itself is never modified.
- One export creates one generation `NNNN_<job>_<timestamp>Z.mhl` and appends a
  `<hashlist sequencenr>` entry with its C4 ID to `ascmhl_chain.xml`; the chain
  keeps every generation, so delivery history stays auditable.
- Hash elements follow the official v2.0 schema order (`c4`, `md5`, `sha1`,
  `xxh128`, `xxh3`, `xxh64`). SHA-256 snapshots are re-read once and recorded as
  MD5 + XXH64 because the schema has no SHA-256 element.
- Directory and root hashes follow ASC MHL Appendix G: content hashes are taken
  over the sorted digest list, structure hashes over the sorted
  `child-name + raw child digest` list (`mhl::compute_export_dir`).
- Files whose digest differs from the previous generation are marked
  `action="failed"` and excluded from directory hashes; unchanged files are
  marked `action="verified"`; new files are `action="original"`.
- Verification resolves a `.mhl` file, an `ascmhl/` directory, or a snapshot
  directory (newest generation), re-hashes listed files with every supported
  algorithm in one pass, and recomputes directory and root hashes.
- Manifest paths pass the same traversal and reserved-name validation as
  restore. Missing, resized, hash-mismatched, unsafe, and unreadable files are
  reported as typed issues; verification never repairs or rewrites the
  delivery.
- A chain C4 mismatch is reported as a warning: it means the `.mhl` file
  changed after export even if its internal hashes are self-consistent.

## Remote transfer invariants

- The remote layer is independent from the local backup destination engine.
- Uploads use a remote `.lattice-part` file.
- A remote byte offset enables resume when the server supports it.
- Read-back verification happens before the temporary file is renamed.
- Existing files are not overwritten by default.
- Credentials are loaded from the operating-system credential vault and are
  never stored in frontend profiles or task templates.
- Plain FTP is visibly marked as unencrypted.

## Persistence

Non-sensitive UI state is stored in WebView local storage:

- Saved local workspace paths.
- Task templates and schedules.
- Remote profiles without passwords.
- UI language and theme.
- Notification and close-to-tray preferences.
- Recent report summaries.

The main window can hide into the system tray so scheduled tasks keep running.
Completion notifications are emitted only while the window is in the background.

Snapshot metadata is stored in `.lattice-snapshot.json`. Reports are stored under
`.lattice-reports` inside each completed snapshot. Restore results are shown in
the current session and are not written to the report history.

The optional report logo path is part of the local settings and is skipped when
`ReportDocument` is serialized, so it never appears in JSON reports. The HTML
report embeds a resized PNG as a base64 data URI; the PDF embeds an RGB raster
(26 × 10 mm maximum) in the report hero.

## Failure behavior

- Cancellation and transfer failure leave resumable partial data when safe.
- Failed read-back verification removes the inconsistent remote temporary file.
- Report generation failure does not roll back verified backup data.
- A failed destination is reported without invalidating successful destinations.

## Trust boundaries

- Local source data is trusted as user-selected input.
- Remote hosts are untrusted until certificate or SSH host-key validation
  succeeds.
- Remote profiles and logs may contain sensitive paths; users must redact them
  before publishing diagnostics.
