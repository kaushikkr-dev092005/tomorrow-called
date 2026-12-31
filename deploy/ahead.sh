#!/usr/bin/env bash
# From your machine: puts the code on the computer that lives in the future.
set -euo pipefail
export MSYS_NO_PATHCONV=1
ORG="${FLY_ORG:-personal}"; NAME="${TC_AHEAD:-ahead}"; cd "$(dirname "$0")/.."
tar -czf - package.json src shop deploy/ahead-setup.sh deploy/shop-setup.sh | fly sprites exec -o "$ORG" -s "$NAME" -- bash -c \
  'd=$(mktemp -d); cat > $d/c.tgz; tar -xz -C $d -f $d/c.tgz deploy/ahead-setup.sh; bash $d/deploy/ahead-setup.sh < $d/c.tgz; rm -rf $d'
