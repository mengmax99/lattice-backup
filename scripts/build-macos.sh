#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v cargo >/dev/null 2>&1; then
  echo "Rust/Cargo was not found. Install rustup from https://rustup.rs/." >&2
  exit 1
fi

npm ci --no-audit --no-fund
node scripts/prepare-media-runtime.mjs

UPDATER_CONFIG=""
cleanup() {
  if [[ -n "$UPDATER_CONFIG" && -f "$UPDATER_CONFIG" ]]; then
    rm -f "$UPDATER_CONFIG"
  fi
}
trap cleanup EXIT

if [[ -n "${LATTICE_UPDATE_ENDPOINT:-}" && -n "${LATTICE_UPDATER_PUBLIC_KEY:-}" ]]; then
  UPDATER_CONFIG="$(mktemp "${TMPDIR:-/tmp}/lattice-updater.XXXXXX.json")"
  node scripts/prepare-updater-config.mjs "$UPDATER_CONFIG"
  npx tauri build --config "$UPDATER_CONFIG"
else
  npx tauri build
fi
