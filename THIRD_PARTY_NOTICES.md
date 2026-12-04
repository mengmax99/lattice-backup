# Third-Party Notices

Lattice Backup is licensed under **GNU AGPL v3.0 or later**. Third-party
components remain under their own licenses. This file summarizes the principal
third-party components used by the application. The lock files
(`package-lock.json` and `src-tauri/Cargo.lock`) are the authoritative record of
resolved versions.

## Bundled runtime components

| Component | Version/source | License | Notes |
| --- | --- | --- | --- |
| FFmpeg | `ffmpeg-static` 5.3.0 | GPL-3.0-or-later | Media probe, still-frame extraction |
| FFprobe | `ffprobe-static` 3.1.0 package and bundled binary | MIT package plus FFmpeg binary terms | Media metadata probing |
| Noto Sans SC | Medium, Bold, Variable | SIL Open Font License 1.1 | Embedded Chinese text in PDF reports |
| Noto Sans | Regular, Bold | SIL Open Font License 1.1 | Latin and Cyrillic text in PDF reports |
| Vazirmatn | Regular, Bold | SIL Open Font License 1.1 | Arabic text, shaping, Latin fallback, and right-to-left PDF reports |
| Nanum Gothic | Regular, Bold | SIL Open Font License 1.1 | Korean text in PDF reports |
| genpdf | 0.2.0, vendored from <https://git.sr.ht/~ireas/genpdf-rs> | Apache-2.0 OR MIT | PDF layout engine; upstream SPDX notices preserved |

The bundled license texts are under `src-tauri/resources/licenses/`.

## Rust dependencies

Principal direct dependencies:

| Crate | Version | License |
| --- | --- | --- |
| anyhow | 1.0 | MIT OR Apache-2.0 |
| arabic_reshaper | 0.4 | MIT |
| chrono | 0.4 | MIT OR Apache-2.0 |
| fs2 | 0.4 | MIT OR Apache-2.0 |
| genpdf | 0.2 | Apache-2.0 OR MIT |
| image | 0.23 | MIT |
| keyring | 4.2 | MIT OR Apache-2.0 |
| md-5 | 0.10 / 0.11 | MIT OR Apache-2.0 |
| rayon | 1.12 | MIT OR Apache-2.0 |
| regex | 1.x | MIT OR Apache-2.0 |
| russh | 0.65 | Apache-2.0 |
| russh-sftp | 4.0 | Apache-2.0 |
| rust_xlsxwriter | 0.105 | MIT OR Apache-2.0 |
| serde / serde_json | 1.x | MIT OR Apache-2.0 |
| sha1 / sha2 | RustCrypto hashes | MIT OR Apache-2.0 |
| suppaftp | 13.1 | MIT OR Apache-2.0 |
| tauri | 2.x | Apache-2.0 OR MIT |
| tauri-plugin-process | 2.4 | Apache-2.0 OR MIT |
| tauri-plugin-updater | 2.14 | Apache-2.0 OR MIT |
| tokio | 1.x | MIT |
| unicode-bidi | 0.3 | MIT OR Apache-2.0 |
| uuid | 1.x | Apache-2.0 OR MIT |
| walkdir | 2.x | Unlicense OR MIT |

Development-only test dependencies include `libunftp`, `unftp-sbe-fs`,
`rcgen`, `rustls`, `tempfile`, and `tokio-rustls`. License metadata for all
transitive Rust packages is available from Cargo package metadata and
`src-tauri/Cargo.lock`.

## JavaScript dependencies

| Package | Version | License |
| --- | --- | --- |
| React / React DOM | 19.x | MIT |
| Tauri API / CLI / dialog plugin | 2.x | Apache-2.0 OR MIT |
| Tauri process plugin | 2.4 | Apache-2.0 OR MIT |
| Tauri updater plugin | 2.14 | Apache-2.0 OR MIT |
| Lucide React | 0.468 | ISC |
| Vite | 6.x | MIT |
| TypeScript | 5.7 | Apache-2.0 |
| ffmpeg-static | 5.3 | GPL-3.0-or-later |
| ffprobe-static | 3.1 | MIT |

## Distribution obligations

- Distributors must provide the complete corresponding source for the
  AGPL-licensed application and GPL-licensed FFmpeg build they ship.
- Preserve all copyright, attribution, and license files included with binary
  releases.
- Do not replace the bundled FFmpeg build with a differently licensed build
  without updating this notice and the release source offer.
- A binary distributor should provide a durable written offer or equivalent
  mechanism for obtaining the corresponding source when required by GPL.
