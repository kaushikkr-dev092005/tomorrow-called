// Loads saved round reports into a local store, so the pages can be worked on without a Sprite.
// Usage: node lab/seed.ts <data dir> <reports.jsonl>
import { readFileSync } from 'node:fs';
import { Store } from '../src/here/store.ts';
import { group, when, write } from '../src/here/words.ts';
import type { RoundReport } from '../src/types.ts';

const [dir, file] = process.argv.slice(2);
const store = new Store(dir!);
for (const line of readFileSync(file!, 'utf8').trim().split('\n')) {
  const { report: r } = JSON.parse(line) as { report?: RoundReport };
  if (!r) continue;
  store.watch({ name: r.repo, trips: [120, 365], shown: true, ...(r.repo === 'salesforce/tough-cookie' ? { confirmedBy: 'https://github.com/salesforce/tough-cookie/issues/699' } : {}) });
  store.addRound(r);
  group(r.findings).forEach((findings, i) => store.save({ id: `seed-${r.repo}-${i}`, repo: r.repo, sha: r.sha, calledAt: r.trueNow, calledFrom: r.aheadAt, breaksAt: when(findings[0]!), findings, text: write(r.repo, findings, r.trueNow) }));
}
