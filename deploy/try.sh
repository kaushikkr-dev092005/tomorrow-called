#!/usr/bin/env bash
# From your machine: runs this version on `here` beside the public one, on ports nobody else can reach.
# Look at it with:  fly sprites proxy -s here 8095:8090 8096:8091
set -euo pipefail
export MSYS_NO_PATHCONV=1; ORG="${FLY_ORG:-personal}"; NAME="${TC_HERE:-here}"; cd "$(dirname "$0")/.."
tar -czf - package.json package-lock.json src lab | fly sprites exec -o "$ORG" -s "$NAME" -- bash -c '
  sudo mkdir -p /opt/next /srv/next && sudo chown "$(id -un):" /opt/next /srv/next
  rm -rf /opt/next/src /opt/next/lab && tar -xz -C /opt/next && cd /opt/next
  [ -d node_modules ] || cp -r /opt/tomorrow/node_modules .
  [ -f /srv/next/tomorrow.db ] || { cp /srv/tomorrow/tomorrow.db* /srv/next/; }
  for p in $(pgrep -f "[b]in/node .*src/here/server.ts"); do [ "$(readlink /proc/$p/cwd)" = /opt/next ] && kill "$p"; done; sleep .4
  TC_DATA=/srv/next PORT=8090 DESK_PORT=8091 setsid nohup node --disable-warning=ExperimentalWarning src/here/server.ts > /tmp/next.log 2>&1 < /dev/null &
  for _ in $(seq 40); do curl -sf localhost:8090/api/state >/dev/null && echo "the next version is up" && break; sleep .2; done; cat /tmp/next.log'
