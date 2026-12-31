#!/usr/bin/env bash
# Runs inside the `here` Sprite. Safe to run again. Data lives outside the code, so it survives.
set -euo pipefail
sudo mkdir -p /opt/tomorrow /srv/tomorrow && sudo chown "$(id -un):" /opt/tomorrow /srv/tomorrow
rm -rf /opt/tomorrow/src && tar -xz -C /opt/tomorrow
cd /opt/tomorrow && npm ci --omit=dev --silent --no-audit --no-fund
register() { sprite-env service register "$@" >/dev/null 2>&1 || true; }
register http --port 8080 --protocol http --restart always -- /bin/bash -lc 'cd /opt/tomorrow && TC_DATA=/srv/tomorrow exec node --disable-warning=ExperimentalWarning src/here/server.ts'
# The desk is the same program on a second port, so it needs an address but no process.
register desk --port 8081 --protocol http
sprite-env services restart http >/dev/null 2>&1 || true
for _ in $(seq 40); do curl -sf localhost:8080/api/state >/dev/null && echo ready && break; sleep 0.3; done
