#!/usr/bin/env bash
# From your machine: a round on this folder's code, and a repair, on `here`, without waiting for it.
#   lab/bg.sh start <owner/name> [folder] [title] [--mend]     lab/bg.sh wait
set -euo pipefail
export MSYS_NO_PATHCONV=1; cd "$(dirname "$0")/.."; ORG="${FLY_ORG:-personal}"; DATA="${DATA:-/srv/next}"; HOME_DIR="${HOME_DIR:-/opt/next}"
on() { fly sprites exec -o "$ORG" -s here -- "$@"; }
if [ "$1" = start ]; then shift
  tar -czf - --exclude=node_modules --exclude=.git --transform 's#^\./#x/#' . | on env DATA="$DATA" HOME_DIR="$HOME_DIR" bash -c 'cat > /tmp/code.tgz; sprite-env keep-awake --for 50m >/dev/null 2>&1; cd "$HOME_DIR"; TC_DATA="$DATA" setsid nohup node --disable-warning=ExperimentalWarning lab/local-round.ts "$@" > /tmp/bg.log 2>&1 < /tmp/code.tgz & sleep 1; echo started' _ "$@"
else
  for _ in $(seq "${2:-27}"); do L=$(on bash -c 'cat /tmp/bg.log; ps -eo args | grep -q "bin/node .*[l]ab/local-round.ts" && echo RUNNING' 2>/dev/null || true); [[ "$L" == *RUNNING* ]] || break; sleep 17; done; echo "$L" | cut -c1-900
fi
