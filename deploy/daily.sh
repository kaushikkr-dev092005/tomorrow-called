#!/usr/bin/env bash
# From your machine: a round every morning, even while everything is asleep.
#   deploy/daily.sh ["0 6 * * *"] [Asia/Kolkata]
set -euo pipefail
export MSYS_NO_PATHCONV=1
fly sprites automations create -o "${FLY_ORG:-personal}" -s "${TC_HERE:-here}" morning-round --cron "${1:-0 6 * * *}" --timezone "${2:-UTC}" \
  --timeout 1h --after sleep_if_woken --exec -- curl -sS -X POST -H 'x-desk: yes' -d '{}' http://localhost:8081/api/round
