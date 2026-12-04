# Privacy

Lattice Backup is a local-first desktop application.

## Data collection

- The application contains no telemetry, analytics, advertising, or automatic log
  upload.
- Source files are read-only during scanning and copying.
- Remote passwords are stored in Windows Credential Manager, macOS Keychain, or
  the Linux Secret Service rather than in settings files.
- Reports and snapshots are written only to destinations selected by the user.

## Local application data

The desktop interface stores non-sensitive preferences and task metadata in its
local WebView storage, including:

- selected workspace paths;
- task templates and schedules;
- remote profile metadata without passwords;
- UI language and theme;
- recent report summaries.

Diagnostic logs are stored in the platform application-data directory. Raw local
logs may contain local paths and remote endpoint information and should be
reviewed before sharing.

The in-app diagnostic export automatically redacts common local paths, network
paths, URLs, IP addresses, email addresses, and UUID-like identifiers. Users
must still review the exported text before attaching it to a GitHub issue.

## Network connections

The application connects to remote systems only when the user configures and
tests a remote transfer or starts an upload. If automatic updates are configured
by a distributor, the updater contacts the configured HTTPS endpoint. Opening an
external link delegates the request to the operating system's default browser.

No source-file content or diagnostic data is sent to the project author
automatically.

## User control

Users can:

- clear backup history from the task-history page;
- remove workspace and remote entries in the interface;
- open or export diagnostic logs from Preferences;
- delete local application data using their operating system's application-data
  management tools.

Backup snapshots and reports live in user-selected destinations and must be
removed by the user from those locations.
