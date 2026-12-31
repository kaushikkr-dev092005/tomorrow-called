#!/usr/bin/env bash
# From your machine: takes this folder ahead as it is now, before it has been published.
#   lab/send-local.sh <name on the other computer> [folder] [trips]
set -euo pipefail
export MSYS_NO_PATHCONV=1; cd "$(dirname "$0")/.."
SLUG="$1"; FOLDER="${2:-}"; TRIPS="${3:-30,120,365}"
tar -czf - --exclude=node_modules --exclude=.git --transform 's#^\./#x/#' . | fly sprites exec -o "${FLY_ORG:-personal}" -s "${TC_AHEAD:-ahead}" -- env SLUG="$SLUG" FOLDER="$FOLDER" TRIPS="$TRIPS" TRUE_NOW="$(date +%s)000" bash -c '
  cat > /tmp/local.tgz; curl -sS -X PUT --data-binary @/tmp/local.tgz "localhost:7000/repos/$SLUG?sha=local" >/dev/null
  node -e "
    const { SLUG: slug, FOLDER: folder, TRIPS, TRUE_NOW } = process.env;
    fetch(\"http://localhost:7000/rounds\", { method: \"POST\", body: JSON.stringify({ slug, ...(folder ? { folder } : {}), repo: slug, sha: \"local\", trueNow: +TRUE_NOW, trips: TRIPS.split(\",\").map(Number) }) })
      .then((r) => r.text()).then((t) => console.log(t.trim().split(\"\\n\").at(-1)))"'
