// Runs on `here`, with this folder's code as a tar.gz on stdin: does a real round on it before it is published.
//   node lab/local-round.ts <owner/name> [folder] [title] [--mend]
import { Readable } from 'node:stream';
import { Agent } from '../src/here/agent.ts';
import { keyOf, Store } from '../src/here/store.ts';
import type { RoundEvent } from '../src/types.ts';

const args = process.argv.slice(2), mend = args.includes('--mend'), [name, folder, title] = args.filter((a) => a !== '--mend');
const store = new Store(process.env.TC_DATA!), agent = new Agent(store), w = { name: name!, ...(folder ? { folder } : {}), ...(title ? { title } : {}), trips: folder ? [30, 120, 200, 365, 425, 1100, 4100] : [30, 120, 365], shown: true };
const t0 = Date.now(), log = (e: RoundEvent) => { const t = `${((Date.now() - t0) / 1000).toFixed(0)}s`.padStart(5); if (e.type === 'step') console.log(t, e.text.slice(0, 400)); if (e.type === 'moment') console.log(t, 'found', new Date(e.moment.before).toISOString(), e.test); if (e.type === 'error') console.log(t, 'ERROR', e.message.slice(0, 600)); };
store.watch(w);
const messages = await agent.round(w, log, { sha: 'unpublished', archive: Readable.toWeb(process.stdin) as ReadableStream<Uint8Array> });
for (const m of messages) console.log(new Date(m.breaksAt).toISOString().slice(0, 16), m.findings[0]!.shape, '|', m.text);
if (mend) {
  await agent.mend(keyOf(w), log);
  const fix = store.messages().find((m) => m.repo === keyOf(w))!.fix!;
  console.log(`\nMended by ${fix.model}, ${fix.refused} refused.\n${fix.summary}`); for (const c of fix.changes) console.log(`- ${c.test}: ${c.cause} -> ${c.change}`);
  for (const c of fix.checks) console.log(new Date(c.at).toISOString().slice(0, 16), `${c.passed} pass, ${c.failed} fail`);
}
