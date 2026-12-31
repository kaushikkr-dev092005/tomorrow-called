# Runs on `ahead`: sends each sample through the real service and prints what happened.
d=$(mktemp -d); tar -xz -C $d
for f in "$@"; do
  mkdir -p $d/r/x; rm -rf $d/r/x/*; cp -r $d/lab/fixtures/$f/. $d/r/x/; tar -czf $d/$f.tgz -C $d/r x
  curl -sS -X PUT --data-binary @$d/$f.tgz "localhost:7000/repos/fixture-$f?sha=dev"; echo
  curl -sSN localhost:7000/rounds -d "{\"slug\":\"fixture-$f\",\"repo\":\"fixture/$f\",\"sha\":\"dev\",\"trueNow\":$TRUE_NOW}" | node -e '
    const iso=t=>new Date(t).toISOString().replace(".000","");let b="",n=0;process.stdin.on("data",c=>b+=c).on("end",()=>{for(const l of b.trim().split("\n")){const e=JSON.parse(l);
    if(e.type==="run")n++; else if(e.type==="step")console.log("step",e.text); else if(e.type==="error")console.log("ERROR",e.message);
    else if(e.type==="report"){const r=e.report;console.log(`${r.suite}: home ${JSON.stringify(r.home)} ahead ${JSON.stringify(r.ahead)} runs ${r.runs} in ${(r.ms/1000).toFixed(1)}s unstable ${JSON.stringify(r.unstable)}`);
    for(const f of r.findings)console.log("  ",f.test.id.split("::").pop().padEnd(24),f.shape.padEnd(9),iso(f.moment.after),"->",iso(f.moment.before),f.moment.landmark?"landmark "+iso(f.moment.landmark):"")}}})'
done; rm -rf $d; echo "resting at $(date -u +%FT%TZ)"
