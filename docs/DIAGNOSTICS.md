# Diagnostic Logs

Lattice Backup writes diagnostic logs locally and never uploads them
automatically.

## From the application

Open **Preferences → Diagnostic log** to:

- open the current log in the default text editor;
- export a diagnostic report;
- open the log directory containing current and previous logs.

An exported report includes the application version, operating system,
architecture, and recent log entries. It automatically redacts local paths,
network paths, URLs, IP addresses, email addresses, and UUID-like identifiers.
The user should still review the report before sharing it.

## Submitting a useful report

1. Reproduce the problem and note the exact steps.
2. Export a diagnostic report from Preferences.
3. Open the exported text file and confirm that sensitive information is
   removed.
4. Attach the file to a GitHub bug report.
5. Include the affected platform, transfer protocol, and expected result.

Do not attach passwords, OTP codes, private keys, cloud-drive tokens, complete
bank information, or unredacted personal paths.

Panic details are written to the log when the Rust backend catches a panic.
Frontend errors and unhandled promise rejections are also forwarded to the local
diagnostic log.
