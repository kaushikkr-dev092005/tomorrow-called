// A stand-in for the travellers, for working on the page without Sprites. It moves no clock:
// it answers as tough-cookie would, from the date its own issue gives. Never deployed.
import { createServer } from 'node:http';
const BREAKS = Date.parse('2027-04-18T21:06:29Z'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
createServer(async (req, res) => {
  let s = ''; for await (const c of req) s += c; const b = s ? JSON.parse(s) : {}, say = (e) => res.write(JSON.stringify(e) + '\n');
  if (req.url === '/clock') return res.end(JSON.stringify({ now: Date.now() + 7 * 864e5, livesAheadDays: 7, travelling: false }));
  if (req.url === '/visits') { say({ type: 'clock', at: b.at, why: '' }); await wait(1400); const f = b.at >= BREAKS; say({ type: 'run', at: b.at, passed: f ? 1057 : 1059, failed: f ? 2 : 0, ms: 1406, failing: f ? ['x > Set/get cookie tests CHROMIUM0016', 'x > Set/get cookie tests CHROMIUM0017'] : [] }); }
  if (req.url === '/lines') { const t = Date.UTC(2027, 0, 1); for (const at of [Date.now(), Date.now() + 864e5, t, t - 2000]) { await wait(180); say({ type: 'run', at, ms: 90, passed: at < t ? 1 : 0, failed: at < t ? 0 : 1, failing: [] }); } say({ type: 'line', verdict: 'breaks', shape: 'for-good', moment: { after: t - 1200, before: t, landmark: t } }); }
  res.end();
}).listen(8099);
