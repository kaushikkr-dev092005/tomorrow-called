import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { streamEvents } from '../src/stream.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function serving(handler: Parameters<typeof createServer>[1], use: (url: string) => Promise<void>) {
  const s = createServer(handler as never).listen(0); await new Promise((r) => s.once('listening', r));
  try { await use(`http://127.0.0.1:${(s.address() as AddressInfo).port}`); } finally { s.closeAllConnections(); s.close(); }
}

test('a quiet stream keeps beating, and the beats are not events', async () => {
  await serving((_q, res) => void streamEvents(res, async (emit) => { await wait(120); emit({ type: 'step', text: 'done' }); }, { heartbeatMs: 20 }), async (url) => {
    const body = await (await fetch(url)).text();
    assert.ok(body.split('\n').filter((l) => !l).length >= 3, 'blank lines arrived while it was quiet');
    assert.deepEqual(body.split('\n').filter(Boolean).map((l) => JSON.parse(l)), [{ type: 'step', text: 'done' }]);
  });
});

test('stops working once the caller has gone', async () => {
  let steps = 0, stopped!: () => void; const ended = new Promise<void>((r) => { stopped = r; });
  await serving((_q, res) => void streamEvents(res, async (emit) => { for (let i = 0; i < 200; i++) { emit({ type: 'step', text: '' }); steps++; await wait(10); } }, { stopIfAlone: true }).then(stopped), async (url) => {
    const leave = new AbortController(), res = await fetch(url, { signal: leave.signal });
    await res.body!.getReader().read(); leave.abort(); await ended;
    assert.ok(steps < 100, `kept going for ${steps} steps`);
  });
});

test('reports a failure to whoever is still there', async () => {
  await serving((_q, res) => void streamEvents(res, async () => { throw new Error('no tests'); }), async (url) => {
    assert.deepEqual(JSON.parse((await (await fetch(url)).text()).trim()), { type: 'error', message: 'no tests' });
  });
});

test('asks again when the line drops before an answer, but not for ever', async () => {
  const { ask } = await import('../src/here/ahead.ts'); let asked = 0, drops = 1;
  const server = createServer((req, res) => { asked++; if (drops-- > 0) req.socket.destroy(); else res.end('here'); }); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  assert.equal(await (await ask(url, { method: 'POST', body: '{}' })).text(), 'here'); assert.equal(asked, 2);
  drops = 99; asked = 0; await assert.rejects(ask(url, { method: 'POST', body: '{}' }, 5000, 3)); assert.equal(asked, 3);
  server.close();
});

test('sends the whole project again when an upload is cut off', async () => {
  let uploads = 0; const got: number[] = [];
  const server = createServer((req, res) => {
    if (req.url === '/clock') return void res.end('{}');
    uploads++; let size = 0; req.on('error', () => {});
    if (uploads === 1) return void req.once('data', () => req.socket.destroy());
    req.on('data', (d: Buffer) => { size += d.length; }).on('end', () => { got.push(size); res.end('{"ok":true}'); });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); process.env.TC_AHEAD_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { send } = await import(`../src/here/ahead.ts?${'again'}`) as typeof import('../src/here/ahead.ts');
  await send('a--b', 'abc', async () => new Blob([new Uint8Array(300_000)]).stream() as ReadableStream<Uint8Array>);
  assert.equal(uploads, 2); assert.deepEqual(got, [300_000]);
  server.closeAllConnections(); server.close();
});
