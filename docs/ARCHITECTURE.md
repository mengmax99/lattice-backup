# Architecture

Lattice Backup is split into independent layers so that new transports and
report formats do not change the local copy invariants.

```text
React UI
  ├─ local backup workflow
  ├─ task scheduler
  └─ native remote workflow
          │
          ▼
Tauri commands
  ├─ scanner ─────────────► content records and fingerprints
  ├─ backup ──────────────► local/network-mounted copy engine
  │    └─ snapshots ──────► immutable manifests and reuse decisions
  ├─ report ──────────────► HTML / PDF / XLSX / JSON / CSV
  └─ remote ──────────────► SFTP / FTPS / FTP upload engine
```

## Local backup invariants

- Scanning reads source files and never mutates them.
- Files are copied through temporary names or `.lattice-part` files.
- Existing files are only accepted after size and, when enabled, hash checks.
- A final target name is created only after the temporary copy is complete.
- Snapshot directories are unique and are not overwritten by later runs.
- Unchanged local snapshot files prefer same-volume hard links.
- A failed hard link falls back to a full copy.
- Old snapshots are retained unless the user explicitly enables retention.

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
- Recent report summaries.

Snapshot metadata is stored in `.lattice-snapshot.json`. Reports are stored under
`.lattice-reports` inside each completed snapshot.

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
