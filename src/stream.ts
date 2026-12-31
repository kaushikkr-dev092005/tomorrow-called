/**
 * Sends events as they happen, one JSON object per line.
 *
 * A slow test suite can be silent for minutes, and connections that go quiet get
 * cut along the way. A blank line every few seconds keeps this one open, and
 * every reader skips blank lines.
 */
import type { ServerResponse } from 'node:http';
import type { RoundEvent } from './types.ts';

const HEARTBEAT_MS = 5000;
export class NobodyListening extends Error {}

export async function streamEvents(
  res: ServerResponse,
  work: (emit: (e: RoundEvent) => void) => Promise<void>,
  o: { headers?: Record<string, string>; /** Give up the work once the caller has gone. */ stopIfAlone?: boolean; heartbeatMs?: number } = {},
): Promise<void> {
  res.writeHead(200, { ...o.headers, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
  res.flushHeaders();
  const write = (line: string) => { if (!res.destroyed && !res.writableEnded) res.write(line); };
  const beat = setInterval(() => write('\n'), o.heartbeatMs ?? HEARTBEAT_MS);
  try {
    await work((e) => {
      if (o.stopIfAlone && res.destroyed) throw new NobodyListening('The caller has gone.');
      write(JSON.stringify(e) + '\n');
    });
  } catch (e) {
    if (!(e instanceof NobodyListening)) console.error((e as Error).message);
    write(JSON.stringify({ type: 'error', message: (e as Error).message }) + '\n');
  } finally {
    clearInterval(beat);
    res.end();
  }
}
