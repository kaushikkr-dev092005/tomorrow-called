#!/usr/bin/env bash
# Can this computer be moved into the future, and does it stay there?
# Usage: clock-probe.sh [days-ahead] [seconds-to-watch]
# Always puts the clock back, using the monotonic clock as the reference.
set -u
DAYS="${1:-7}"; WATCH="${2:-40}"; SHIFT=$((DAYS * 86400))
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo -n"
up() { cut -d' ' -f1 /proc/uptime; }
wall() { date +%s.%N; }
calc() { awk "BEGIN { printf \"%.3f\", $1 }"; }

echo "kernel      $(uname -sr)"
echo "init        $(cat /proc/1/comm)"
echo "caps        $(awk '/CapEff/ {print $2}' /proc/self/status) (uid $(id -u))"
echo "clocksource $(cat /sys/devices/system/clocksource/clocksource0/current_clocksource 2>/dev/null || echo unknown)"
echo "ptp         $(ls /dev/ptp* 2>/dev/null | tr '\n' ' ')"
echo "time daemon $(ps -eo comm 2>/dev/null | grep -E 'chronyd|ntpd|timesyncd' | tr '\n' ' ')"

W0=$(wall); U0=$(up)
restore() { $SUDO date -s "@$(calc "$W0 + $(up) - $U0")" >/dev/null 2>&1; }

if ! ERR=$($SUDO date -s "@$(calc "$W0 + $SHIFT")" 2>&1 >/dev/null); then
  echo "RESULT      refused: $ERR"; exit 2
fi
trap restore EXIT
echo "moved to    $(date -u +%FT%TZ)"

off() { calc "$(wall) - ($W0 + $(up) - $U0)"; }
END=$((SECONDS + WATCH)); STEPPED=""
while [ $SECONDS -lt $END ]; do
  O=$(off)
  if awk "BEGIN { exit !($O < $SHIFT - 60) }"; then STEPPED="$((WATCH - (END - SECONDS)))"; break; fi
  sleep 1
done
T=$(mktemp); echo "new file    $(date -u -r "$T" +%F)"; rm -f "$T"
command -v python3 >/dev/null && echo "python      $(python3 -c 'import datetime;print(datetime.datetime.now(datetime.timezone.utc).date())')"
command -v node >/dev/null && echo "node        $(node -p 'new Date().toISOString().slice(0,10)')"
if [ -n "$STEPPED" ]; then echo "RESULT      stepped back after ${STEPPED}s"; exit 3; fi
echo "RESULT      stayed ahead for ${WATCH}s, offset $(off)s of ${SHIFT}s"
