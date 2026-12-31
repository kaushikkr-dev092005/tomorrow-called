// Runs on `here`: has the AI mend one watched project, and shows what it did.   node lab/mend.ts <key>
import { Agent } from '../src/here/agent.ts';
import { Store } from '../src/here/store.ts';
const store = new Store(process.env.TC_DATA!), key = process.argv[2]!, t0 = Date.now();
await new Agent(store).mend(key, (e) => { if (e.type === 'step') console.log(`${Math.round((Date.now() - t0) / 1000)}s`.padStart(5), e.text.slice(0, 500)); });
const fix = store.messages().find((m) => m.repo === key)!.fix!;
console.log(`\nMended by ${fix.model} in ${Math.round((Date.now() - t0) / 1000)}s, ${fix.refused} refused.\n${fix.summary}`); for (const c of fix.changes) console.log(`- ${c.test.split('.').at(-1)}: ${c.cause} -> ${c.change}`);
for (const c of fix.checks) console.log(new Date(c.at).toISOString().slice(0, 16), `${c.passed} pass, ${c.failed} fail`);
