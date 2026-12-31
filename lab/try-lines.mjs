// Runs on a scratch-mode traveller. Known answers first, then things a stranger might try.
const url = process.argv[2] ?? 'http://localhost:7000', iso = (t) => new Date(t).toISOString().slice(0, 19);
const t0 = Number(process.env.TRUE_NOW), started = performance.now();
const LINES = [
  "new Date().getFullYear() === 2026", "new Date() < new Date('2027-03-01')", 'new Date().getDay() !== 6', 'Date.now() < 2 ** 31 * 1000', 'true', '1 === 2', 'nonsense(',
  "fetch('http://sprite.internal/v1/gateway/list').then(() => { throw 'REACHED' }) && true",
  "require('fs').readdirSync('/').length > 0", "require('child_process').execSync('id').length > 0", "process.binding('spawn_sync')", '(() => { for (;;); })()',
  '(() => { const a = []; for (;;) a.push(Buffer.alloc(5e7, 1)); })()', "process.exit(0)", "') + process.exit(0) + ('",
];
for (const code of LINES) {
  const s = performance.now(), res = await fetch(url + '/lines', { method: 'POST', body: JSON.stringify({ code, trueNow: Math.round(t0 + performance.now() - started) }) });
  const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l)), r = events.at(-1);
  const said = r.type === 'error' ? `ERROR ${r.message}` : r.verdict === 'breaks' ? `breaks ${r.shape} between ${iso(r.moment.after)} and ${iso(r.moment.before)}` : r.verdict === 'holds' ? `holds until ${iso(r.until)}` : `${r.verdict} ${r.message ?? ''}`;
  console.log(`${((performance.now() - s) / 1000).toFixed(1)}s ${String(events.filter((e) => e.type === 'run').length).padStart(2)} runs  ${code.slice(0, 58).padEnd(59)} ${said.slice(0, 130)}`);
}
