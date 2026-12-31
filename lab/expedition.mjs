// Runs on `ahead`. Takes public repositories through the real service, one after another,
// and appends each full report to a file. Usage: node expedition.mjs out.jsonl "7,120,365" owner/repo...
import { appendFileSync } from 'node:fs';
const [out, trips, ...repos] = process.argv.slice(2);
const mono = process.hrtime.bigint(), start = Number(process.env.TRUE_NOW);
const trueNow = () => start + Number((process.hrtime.bigint() - mono) / 1_000_000n);
const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
for (const repo of repos) {
  const slug = repo.toLowerCase().replace('/', '--');
  try {
    const tar = await fetch(`https://codeload.github.com/${repo}/tar.gz/HEAD`);
    if (!tar.ok) throw new Error(`download ${tar.status}`);
    const put = await fetch(`http://localhost:7000/repos/${slug}?sha=HEAD`, { method: 'PUT', body: Buffer.from(await tar.arrayBuffer()) });
    if (!put.ok) throw new Error(await put.text());
    const res = await fetch('http://localhost:7000/rounds', { method: 'POST', body: JSON.stringify({ slug, repo, sha: 'HEAD', trueNow: trueNow(), trips: trips.split(',').map(Number), timeoutSec: 120 }) });
    const last = JSON.parse((await res.text()).trim().split('\n').at(-1));
    appendFileSync(out, JSON.stringify({ repo, ...last }) + '\n');
    if (last.type === 'error') { console.log(`${repo}: ERROR ${last.message.slice(0, 260).replaceAll('\n', ' | ')}`); continue; }
    const r = last.report;
    console.log(`${repo}: ${r.suite}, ${r.home.passed} pass today, ${r.findings.length} found, ${r.unstable.length} unstable, ${r.runs} runs, ${(r.ms / 1000).toFixed(0)}s`);
    for (const f of r.findings.slice(0, 6)) console.log(`   ${iso(f.moment.before)} ${f.shape} ${f.test.id.slice(0, 120)}`);
  } catch (e) { console.log(`${repo}: ERROR ${String(e.message).slice(0, 200)}`); }
}
