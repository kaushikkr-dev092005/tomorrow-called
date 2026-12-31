#!/usr/bin/env bash
# Runs inside the `ahead` Sprite. Safe to run again.
set -euo pipefail
id traveller >/dev/null 2>&1 || sudo useradd -m -s /bin/bash traveller
sudo mkdir -p /srv/tomorrow /opt/tomorrow && sudo chown "$(id -un):" /srv/tomorrow /opt/tomorrow
rm -rf /opt/tomorrow/src && tar -xz -C /opt/tomorrow
chmod -R a+rX /opt/tomorrow
sprite-env service register rounds --port 7000 --protocol http --restart always \
  -- /bin/bash -lc 'cd /opt/tomorrow && exec node src/ahead/server.ts' >/dev/null 2>&1 \
  || sprite-env services restart rounds >/dev/null
sprite-env services restart rounds >/dev/null 2>&1 || true
for _ in $(seq 30); do curl -sf localhost:7000/clock && break; sleep 0.3; done; echo
