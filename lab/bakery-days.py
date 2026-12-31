# Runs on `here`: looks in the bakery's window on days that matter, and times each look.
import json,time,urllib.request,datetime as dt
url="http://rounds--ahead.sprite.internal/shop"; ms=lambda s:int(dt.datetime.fromisoformat(s+"+00:00").timestamp()*1000)
def look(at):
    t=time.time(); r=urllib.request.Request(url,data=json.dumps({"at":at,"trueNow":int(time.time()*1000)}).encode()); v=json.load(urllib.request.urlopen(r,timeout=30)); return v,(time.time()-t)*1000
for d in ["2026-12-31T12:00","2027-01-10T12:00","2027-01-11T12:00","2027-03-31T12:00","2027-04-01T12:00","2027-06-14T08:59","2027-06-14T09:01","2028-02-28T12:00","2028-02-29T12:00","2028-03-01T12:00","2038-01-19T03:14","2038-01-19T03:15"]:
    v,t=look(ms(d))
    print(f"{d} {t:4.0f}ms", v["error"] if "error" in v else f"sale {v['saleDaysLeft']}, sourdough {v['loaves'][0]['cents']}, cards {'ok' if v['cards']['ok'] else v['cards']['error'][:120]}, orders {'ok' if v['orders']['ok'] else v['orders']['error']}")
b=ms("2027-01-01T12:00"); s=time.time(); n=60
for i in range(n): look(b+i*6*86400000)
print(f"{n} looks in a row: {(time.time()-s)/n*1000:.0f} ms each")
