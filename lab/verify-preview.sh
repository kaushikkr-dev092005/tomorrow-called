#!/usr/bin/env bash
# Runs against a pre-provisioned, disposable Sprite. No service or clock changes.
set -euo pipefail
: "${TC_PREVIEW_ORG:?Set the test Sprite organisation}"
: "${TC_PREVIEW_SPRITE:?Set a dedicated test Sprite name}"
case "$TC_PREVIEW_SPRITE" in
  here|ahead|scratch|"${TC_HERE:-here}"|"${TC_AHEAD:-ahead}"|"${TC_SCRATCH:-scratch}")
    echo 'Choose a separate test Sprite.' >&2
    exit 2 ;;
esac
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
tar -czf - package.json package-lock.json tsconfig.json src test shop lab/repair-replay.py |
  fly sprites exec -o "$TC_PREVIEW_ORG" -s "$TC_PREVIEW_SPRITE" -- bash -c '
    set -euo pipefail
    d=$(mktemp -d)
    cleanup() { rm -rf -- "$d"; }
    trap cleanup EXIT
    cd "$d"
    tar -xzf -
    npm ci --ignore-scripts --no-audit --no-fund
    npm run typecheck
    TC_REPLAY=1 npm test
  '
