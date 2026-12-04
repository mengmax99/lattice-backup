# Security Policy

## Supported versions

Security fixes are provided for the latest `0.8.x` release. Older development
versions are not separately supported.

## Reporting a vulnerability

Please use GitHub's private **Report a vulnerability** feature in the repository
Security tab. Do not publish credentials, access tokens, private server names,
or unredacted personal paths in a public issue.

Include:

- Affected version and operating system.
- Protocol involved: local filesystem, SMB/UNC, SFTP, FTP, or FTPS.
- Reproduction steps with secrets and personal paths redacted.
- Impact and whether source files, backup snapshots, or credentials are at risk.

Maintainers will acknowledge a complete report as soon as practical and will
coordinate disclosure after a fix is available.

## Credential handling

- Remote passwords are stored in the operating-system credential vault.
- Passwords must not be committed to task templates, settings exports, logs, or
  screenshots.
- SSH host-key fingerprints should be pinned for production SFTP targets.
- Invalid FTPS certificates are disabled by default and must be explicitly
  enabled only for controlled test servers.
- Plain FTP is unencrypted and is marked as insecure in the interface.

## Security-sensitive areas

Review is especially important for changes involving:

- Remote path normalization and traversal prevention.
- Temporary-file verification and rename semantics.
- Credential-vault access and diagnostic logging.
- TLS certificate and SSH host-key validation.
- Conflict handling and automatic snapshot retention.

## Out of scope

The current release is not a system-imaging, bootable-restore, ransomware
protection, or database-consistency backup product.
