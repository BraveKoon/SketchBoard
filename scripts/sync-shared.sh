#!/usr/bin/env bash
# Copies /shared (source of truth) into the apps. `--check` only verifies they match (used by CI).
set -euo pipefail
cd "$(dirname "$0")/.."
status=0
# target:file list. mobile never gets relay.js (Node-only); desktop and server get it.
sync_one() {
  local target="$1"; shift
  mkdir -p "$target"
  for f in "$@"; do
    if [ "${CHECK:-}" = "1" ]; then
      cmp -s "shared/$f" "$target/$f" || { echo "::error::$target/$f is out of sync with shared/$f — run scripts/sync-shared.sh"; status=1; }
    else
      cp "shared/$f" "$target/$f"
    fi
  done
}
[ "${1:-}" = "--check" ] && CHECK=1
sync_one mobile/src/shared board.js board.d.ts sync.js sync.d.ts hwp.js hwp.d.ts library.js library.d.ts
sync_one desktop/src/shared board.js board.d.ts sync.js sync.d.ts hwp.js hwp.d.ts library.js library.d.ts relay.js
sync_one server/src board.js relay.js
exit $status
