#!/usr/bin/env bash
# Runs inside the `ahead` Sprite. Safe to run again.
set -euo pipefail
id traveller >/dev/null 2>&1 || sudo useradd -m -s /bin/bash traveller
sudo mkdir -p /srv/tomorrow /opt/tomorrow && sudo chown "$(id -un):" /srv/tomorrow /opt/tomorrow
rm -rf /opt/tomorrow/src /opt/tomorrow/shop /opt/tomorrow/deploy && tar -xz -C /opt/tomorrow
chmod -R a+rX /opt/tomorrow
# Housekeeping runs whenever its time has come, and here that is several times a minute.
# Left on, it would check for updates in 2038 and clear out files it thinks are years old.
sudo systemctl disable -q --now apt-daily.timer apt-daily-upgrade.timer motd-news.timer man-db.timer dpkg-db-backup.timer e2scrub_all.timer systemd-tmpfiles-clean.timer fstrim.timer cron.service 2>/dev/null || true

# The scratch computer runs visitors' lines of code and has no bakery.
[ "$(hostname)" = scratch ] || bash /opt/tomorrow/deploy/shop-setup.sh
sprite-env service register rounds --port 7000 --protocol http --restart always \
  -- /bin/bash -lc 'cd /opt/tomorrow && exec node src/ahead/server.ts' >/dev/null 2>&1 \
  || sprite-env services restart rounds >/dev/null
sprite-env services restart rounds >/dev/null 2>&1 || true
for _ in $(seq 30); do curl -sf localhost:7000/clock && break; sleep 0.3; done; echo
