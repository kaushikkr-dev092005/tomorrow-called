#!/usr/bin/env bash
# From your machine: puts the public site and your desk on the computer that lives today.
set -euo pipefail
export MSYS_NO_PATHCONV=1
ORG="${FLY_ORG:-personal}"; NAME="${TC_HERE:-here}"; cd "$(dirname "$0")/.."
tar -czf - package.json package-lock.json src deploy/here-setup.sh | fly sprites exec -o "$ORG" -s "$NAME" -- bash -c \
  'd=$(mktemp -d); cat > $d/c.tgz; tar -xz -C $d -f $d/c.tgz deploy/here-setup.sh; bash $d/deploy/here-setup.sh < $d/c.tgz; rm -rf $d'
