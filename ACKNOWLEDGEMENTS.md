# Open-Source Acknowledgements

Lattice Backup is built on public open-source software and does not claim
authorship of third-party components. We thank the projects, maintainers, and
contributors whose work makes this application possible.

## Vendored source code

- **genpdf 0.2.0** by Robin Krahl and contributors is vendored under
  `vendor/genpdf` for reproducible builds. Its original SPDX copyright and
  license notices are preserved. The source is available from
  <https://git.sr.ht/~ireas/genpdf-rs> and is used under the Apache-2.0 or MIT
  license. Documentation and examples remain under CC0-1.0 as stated upstream.

## Application frameworks and libraries

- **Tauri** and its official plugins: Apache-2.0 or MIT.
- **React**, **React DOM**, and **Vite**: MIT.
- **TypeScript**: Apache-2.0.
- **Lucide**: ISC.
- **Tokio**, **Serde**, **Rayon**, **RustCrypto**, **keyring**, **russh**,
  **suppaftp**, **rust_xlsxwriter**, **image**, and the other Rust crates listed
  in `src-tauri/Cargo.lock`.

These projects supply APIs, libraries, protocol implementations, build tooling,
and documentation that the application relies on. Exact dependency versions and
license metadata are recorded in `package-lock.json`,
`src-tauri/Cargo.lock`, and `THIRD_PARTY_NOTICES.md`.

## Bundled tools and assets

- **FFmpeg / FFprobe**, Copyright the FFmpeg developers, are used for media
  probing and still-frame extraction. The bundled build and redistribution terms
  are described in `THIRD_PARTY_NOTICES.md` and
  `src-tauri/resources/licenses/`.
- **Noto Sans / Noto Sans SC**, Copyright Google and contributors, are used
  under the SIL Open Font License 1.1.
- **Vazirmatn**, Copyright Saber Rastikerdar and contributors, is used under the
  SIL Open Font License 1.1.
- **Nanum Gothic**, Copyright Naver Corporation and contributors, is used under
  the SIL Open Font License 1.1.

## Standards and protocol documentation

The project interoperates with SMB, UNC, SFTP, FTPS, FTP, HTML, PDF, Office
Open XML, JSON, and CSV. Public standards and upstream protocol documentation
inform these implementations; the names of those standards remain the property
of their respective organizations.

If you believe a source file or asset is missing attribution, please open an
issue with the file path and the original project so it can be reviewed and
corrected.

---

# 中文致谢

Lattice Backup 使用并依赖公开开源软件，不声称第三方组件由本项目作者原创。
感谢相关项目、维护者和贡献者。

- `vendor/genpdf` 是 **genpdf 0.2.0** 的本地内置副本，原作者为 Robin Krahl
  及贡献者，原 SPDX 版权与许可证声明均完整保留，使用 Apache-2.0 或 MIT
  许可证。
- 应用使用 Tauri、React、Vite、TypeScript、Lucide、Tokio、Serde、Rayon、
  RustCrypto、keyring、russh、suppaftp、rust_xlsxwriter、image 等开源项目。
- 媒体解析和静帧功能使用 FFmpeg / FFprobe。
- PDF 多语言字体来自 Noto Sans、Vazirmatn 和 Nanum Gothic。

完整版本、许可证和分发义务见
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)、
`package-lock.json` 与 `src-tauri/Cargo.lock`。如果发现遗漏署名，请提交
Issue 并附上文件路径和原始项目地址。
