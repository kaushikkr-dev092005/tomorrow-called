#!/usr/bin/env bash
# Runs inside the `ahead` Sprite: Postgres, the card machine, and the bakery. Safe to run again.
set -euo pipefail
if ! command -v pg_lsclusters >/dev/null 2>&1; then
  sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends postgresql >/dev/null
fi
sudo systemctl enable --now postgresql >/dev/null 2>&1 || true
for _ in $(seq 40); do sudo -u postgres psql -qAtc 'select 1' >/dev/null 2>&1 && break; sleep .25; done
role() { sudo -u postgres psql -qAtc "SELECT 1 FROM pg_roles WHERE rolname = '$1'" | grep -q 1 || sudo -u postgres createuser "$1"; }
role "$(id -un)"; role traveller
sudo -u postgres psql -qAtc "SELECT 1 FROM pg_database WHERE datname = 'bakery'" | grep -q 1 || sudo -u postgres createdb -O "$(id -un)" bakery
# Tests run as `traveller`. It may make spaces of its own, and is no kind of administrator.
sudo -u postgres psql -q -c 'GRANT CREATE, CONNECT ON DATABASE bakery TO traveller'

mkdir -p /srv/tomorrow/shop && cd /opt/tomorrow/shop && CGO_ENABLED=0 go build -o /srv/tomorrow/shop/shop .
# The shop trusts whichever card machine is running, so it starts after it, and again whenever it does.
unit() { # name, more about it, arguments
  printf '[Unit]\nDescription=Early Riser: %s\n%bStartLimitIntervalSec=0\n\n[Service]\nUser=%s\nWorkingDirectory=/srv/tomorrow/shop\n%bExecStart=/srv/tomorrow/shop/%s\nRestart=always\nRestartSec=1\n\n[Install]\nWantedBy=multi-user.target\n' "$1" "$2" "$(id -un)" "$4" "$3" | sudo tee "/etc/systemd/system/bakery-$1.service" >/dev/null
}
unit till 'After=network.target\n' 'shop till' 'ExecStartPre=/bin/rm -f till.pem\n'
unit shop 'After=postgresql.service bakery-till.service\nPartOf=bakery-till.service\n' 'shop -addr 127.0.0.1:9000 -space shop' ''
sudo systemctl daemon-reload && sudo systemctl enable -q bakery-till bakery-shop && sudo systemctl restart bakery-till && sudo systemctl start bakery-shop
for _ in $(seq 40); do curl -sf localhost:9000/window | grep -q '"cards":{"ok":true}' && echo 'the bakery is open, and takes cards' && break; sleep .25; done
