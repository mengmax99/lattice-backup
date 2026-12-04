## Summary

Describe the user-visible change and why it is needed.

## Verification

- [ ] `npm run check`
- [ ] `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml`
- [ ] UI checked in Chinese and English
- [ ] Lattice and Terminal themes checked when UI changed
- [ ] Remote tests use local servers only

## Safety

- [ ] Source files remain read-only.
- [ ] No silent overwrite or delete behavior was added.
- [ ] Credentials and personal paths are absent from code, tests, logs, and fixtures.
- [ ] Snapshot/copy ordering remains safe on interruption.

## Platform / limitations

List platform coverage and any known limitations.
