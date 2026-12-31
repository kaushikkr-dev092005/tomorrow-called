# Runs on `here`: records what the live agent answers, so a copy of the page can play it back.
# Prints a tar.gz.   python3 record.py <port>
import base64, datetime as dt, io, json, sys, tarfile, time, urllib.request
port = sys.argv[1]; base = f"http://localhost:{port}"; DAY = 86400; utc = dt.timezone.utc
get = lambda p: urllib.request.urlopen(base + p, timeout=60).read()
def lines(p, body):
    t0 = time.time(); out = []
    with urllib.request.urlopen(urllib.request.Request(base + p, data=json.dumps(body).encode()), timeout=120) as r:
        for l in r:
            if l.strip(): out.append({"after": round(time.time() - t0, 2), **json.loads(l)})
    return out
tar = tarfile.open(fileobj=(buf := io.BytesIO()), mode="w:gz")
def put(name, data): i = tarfile.TarInfo(name); i.size = len(data); tar.addfile(i, io.BytesIO(data))
def log(*a): print(*a, file=sys.stderr, flush=True)

state = json.loads(get("/api/state")); put("state.json", json.dumps(state).encode())
for l in state["incoming"]["lines"]:
    if l.get("file"): put(f"said/{l['file']}", get(f"/said/{l['file']}"))

today = dt.datetime.fromtimestamp(state["now"] / 1000, utc).date(); shown = {}
def look(d, mended):
    q = f"/api/window?day={d.isoformat() if d != today else 'today'}{'&mended=1' if mended else ''}"
    v = json.loads(get(q))["view"]; v.pop("now", None); return v
mendable = any(m["repo"].endswith("/shop") and m.get("fix") for m in state["messages"])
for mended in ([False, True] if mendable else [False]):
    runs, last = [], None; d = today
    while d < dt.date(2040, 1, 1):
        try: v = look(d, mended)
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(4); continue
            raise
        left = v.get("saleDaysLeft"); sale = None if left is None else (d - today).days + left
        same = json.dumps({k: x for k, x in v.items() if k not in ("saleDaysLeft", "soldLastYear")}, sort_keys=True)
        if (same, sale) != last: last = (same, sale); runs.append({"from": d.isoformat(), "sale": sale, "view": {k: x for k, x in v.items() if k not in ("saleDaysLeft",)}})
        near = d < dt.date(2028, 3, 3) or dt.date(2038, 1, 10) < d < dt.date(2038, 1, 25) or (d.month == 2 and d.day > 25)
        d += dt.timedelta(days=1 if near else 7)
        if not near and d.month == 2 and d.day > 26: d = d.replace(day=26)
        if dt.date(2038, 1, 3) < d < dt.date(2038, 1, 11): d = dt.date(2038, 1, 11)
    shown["mended" if mended else "asitis"] = runs; log("windows", "mended" if mended else "as it is", len(runs), "changes")
put("windows.json", json.dumps(shown).encode())

days = {today + dt.timedelta(days=7), dt.date(2027, 4, 1), dt.date(2028, 2, 29), dt.date(2038, 1, 19), dt.date(2027, 12, 25), dt.date(2028, 1, 1)} | {dt.datetime.fromtimestamp(m["breaksAt"] / 1000, utc).date() for m in state["messages"]} | {dt.date(2027, m, 1) for m in (2, 3, 5, 6, 7, 9, 11)}
calls = {}
for d in sorted(days):
    for _ in range(12):
        try: calls[d.isoformat()] = lines("/api/call", {"day": d.isoformat()}); log("called", d, " ".join(e["text"] for e in calls[d.isoformat()] if e["type"] == "say")[:150]); break
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(7)
put("calls.json", json.dumps(calls).encode())
year = today.year; soon = dt.date(year + (today.month + 2) // 12, (today.month + 2) % 12 + 1, 1)
tries = [f"new Date().getFullYear() === {year}", f"new Date() < new Date('{soon.isoformat()}')", f"new Date().getDay() !== {((today.weekday() + 1) % 7 + 2) % 7}", "Date.now() < 2 ** 31 * 1000"]
put("lines.json", json.dumps({c: lines("/api/line", {"code": c}) for c in tries}).encode()); log("lines", tries)
tar.close(); sys.stdout.buffer.write(buf.getvalue())
