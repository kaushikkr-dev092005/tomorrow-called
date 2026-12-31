#!/usr/bin/env bash
# What still works, and what follows the clock, once this computer is N days ahead?
# Leaves the clock ahead on purpose, so the caller can check it survives sleep.
DAYS="${1:-7}"
echo "true now    $(date -u +%FT%TZ)"
echo "go          $(go version 2>&1 | head -1)"
echo "postgres    $(command -v postgres psql pg_ctl 2>/dev/null | tr '\n' ' ')"
echo "gateway now $(curl -sS -m 8 -o /dev/null -w '%{http_code}' http://sprite.internal/v1/gateway/list 2>&1)"
sudo -n date -s "@$(( $(date +%s) + DAYS*86400 ))" >/dev/null && echo "moved to    $(date -u +%FT%TZ)"
D=$(mktemp -d); cd "$D"; printf 'package main\nimport ("fmt";"time")\nfunc main(){fmt.Println(time.Now().UTC().Format("2006-01-02"))}\n' > m.go
CGO_ENABLED=0 go build -o m m.go 2>&1 | tail -2; echo "static go   $(./m) ($(file -b m 2>/dev/null | grep -o 'statically linked'))"
echo "gateway fut $(curl -sS -m 8 -o /dev/null -w '%{http_code}' http://sprite.internal/v1/gateway/list 2>&1)"
for h in github.com registry.npmjs.org pypi.org; do echo "https $h $(curl -sS -m 8 -o /dev/null -w '%{http_code}' https://$h/ 2>&1 | tail -c 90)"; done
echo "offline     $(sudo -n unshare -n -- sudo -n -u "$(id -un)" curl -sS -m 3 https://github.com 2>&1 | tail -c 90)"
echo "tools       $(for t in node npm python3 uv cargo git claude docker; do command -v $t >/dev/null && printf '%s ' $t; done)"
