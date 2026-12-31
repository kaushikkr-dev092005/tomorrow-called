#!/usr/bin/env bash
# Screenshots of the preview, several at once. Each argument is: name|width|height|hour|full or no|script|wait
cd "$(dirname "$0")/.."; OUT="${OUT:?}"; URL="${URL:-http://localhost:8095/}"
if [ "$URL" = http://localhost:8095/ ] && ! curl -sf -m 6 "$URL" >/dev/null; then
  netstat -ano 2>/dev/null | grep -E ':809[56] .*LISTEN' | awk '{print $5}' | sort -u | xargs -r -I{} taskkill //PID {} //F >/dev/null 2>&1
  (timeout 1700 fly sprites proxy -o "${FLY_ORG:-personal}" -s here 8095:8090 8096:8091 >/dev/null 2>&1 &)
  for _ in $(seq 30); do curl -sf -m 4 "$URL" >/dev/null && break; sleep .4; done
fi
for a in "$@"; do IFS='|' read -r n w h hr full js after <<< "$a"; HOUR=$hr SETTLE="${SETTLE:-1500}" timeout 55 node lab/shoot.mjs "$URL" "$OUT/$n.png" "$w" "$h" "$full" "$js" "${after:-0}" 2>&1 | sed "s/^/$n: /" & done; wait
