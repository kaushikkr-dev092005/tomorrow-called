// Runs on a traveller: checks that a good fix is accepted and two bad ones are refused.
const [slug, path, find, good, delay, ...tests] = process.argv.slice(2);
const at = Number(process.env.BREAKS_AT), now = Number(process.env.TRUE_NOW) + Math.round(performance.now());
const [f] = await (await fetch('http://localhost:7000/files', { method: 'POST', body: JSON.stringify({ slug, paths: [path] }) })).json();
for (const [name, replace] of [['a real fix', good], ['only delays it', delay], ['deletes the test', '']]) {
  if (f.content.split(find).length !== 2) throw new Error('find text is not unique');
  const content = replace === '' ? '' : f.content.replace(find, () => replace);
  const res = await fetch('http://localhost:7000/repairs', { method: 'POST', body: JSON.stringify({ slug, trueNow: now, tests, edits: [{ path, content }], at: [at, at + 365 * 864e5] }) });
  const r = JSON.parse((await res.text()).trim().split('\n').at(-1));
  console.log(name.padEnd(17), r.type === 'repair' ? `${r.ok ? 'ACCEPTED' : 'refused '} ${r.checks.map((c) => `${new Date(c.at).toISOString().slice(0, 10)}: ${c.passed} pass ${c.failed} fail`).join(', ')}` : r.message.slice(0, 300));
}
