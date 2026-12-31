// Runs on `here`. Does what the desk does, for public projects, without the GitHub connector:
// the code is downloaded directly instead. Useful for filling the page before connectors exist.
// Usage: node lab/public-round.ts "30,120,365,1100" owner/repo... [--year 2027 owner/repo...]
import { createHash } from 'node:crypto';
import * as ahead from '../src/here/ahead.ts';
import { Store } from '../src/here/store.ts';
import { group, when, write } from '../src/here/words.ts';

const args = process.argv.slice(2), cut = args.indexOf('--year');
const trips = args[0]!.split(',').map(Number), repos = args.slice(1, cut < 0 ? undefined : cut);
const year = cut < 0 ? 0 : Number(args[cut + 1]), lived = cut < 0 ? [] : args.slice(cut + 2);
const store = new Store(process.env.TC_DATA!);
const known: Record<string, string> = { 'salesforce/tough-cookie': 'https://github.com/salesforce/tough-cookie/issues/699' };

for (const repo of repos) {
  try {
    const { sha } = await (await fetch(`https://api.github.com/repos/${repo}/commits/HEAD`, { headers: { 'user-agent': 'tomorrow-called' } })).json() as { sha: string };
    const code = await fetch(`https://codeload.github.com/${repo}/tar.gz/${sha}`);
    if (!sha || !code.ok || !code.body) throw new Error(`could not download (${code.status})`);
    await ahead.send(ahead.slugOf(repo), sha, code.body);
    const r = await ahead.round({ slug: ahead.slugOf(repo), repo, sha, trips });
    store.watch({ name: repo, trips, shown: true, ...(known[repo] ? { confirmedBy: known[repo] } : {}) });
    store.addRound(r);
    const ids = group(r.findings).map((findings) => {
      const id = createHash('sha256').update([repo, ...findings.map((f) => f.test.id).sort()].join('\n')).digest('hex').slice(0, 12);
      store.save({ id, repo, sha, calledAt: r.trueNow, calledFrom: r.aheadAt, breaksAt: when(findings[0]!), findings, text: write(repo, findings, r.trueNow) });
      return id;
    });
    store.keepOnly(repo, ids);
    console.log(repo, `${r.home.passed} pass, ${r.findings.length} found, ${r.runs} runs, ${(r.ms / 1000).toFixed(0)}s`);
    for (const m of store.messages().filter((x) => x.repo === repo)) console.log('  ', m.text);
  } catch (e) { console.log(repo, 'ERROR', (e as Error).message.slice(0, 300)); }
}
for (const repo of lived) {
  const r = store.latestRounds().find((x) => x.repo === repo); if (!r) continue;
  const from = Date.UTC(year, 0, 1, 12), count = (Date.UTC(year + 1, 0, 1, 12) - from) / 864e5, failed: number[] = [], began = Date.now();
  for await (const e of ahead.days(ahead.slugOf(repo), from, count)) { if (e.type === 'day') failed.push(e.failed); if (e.type === 'error') console.log('ERROR', e.message.slice(0, 200)); }
  if (failed.length === count) store.addYear({ repo, sha: r.sha, year, passed: r.home.passed, failed, livedAt: Date.now() });
  console.log(repo, `lived ${failed.length} days of ${year} in ${Math.round((Date.now() - began) / 1000)}s: ${failed.filter((n) => !n).length} good, ${failed.filter(Boolean).length} bad, first bad day ${failed.findIndex(Boolean) + 1}`);
}
