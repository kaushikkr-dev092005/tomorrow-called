/** Talks to the computer that lives in the future, over Fly's private network. */
import type { FileRead, RepairRequest, RoundEvent, RoundReport, TestResult } from '../types.ts';

const BASE = process.env.TC_AHEAD_URL ?? 'http://rounds--ahead.sprite.internal';

const SCRATCH = process.env.TC_SCRATCH_URL ?? 'http://rounds--scratch.sprite.internal';

export const slugOf = (repo: string) => repo.toLowerCase().replace('/', '--');

export async function send(slug: string, sha: string, code: ReadableStream<Uint8Array>): Promise<void> {
  const res = await fetch(`${BASE}/repos/${slug}?sha=${sha}`, { method: 'PUT', body: code, duplex: 'half' } as RequestInit);
  if (!res.ok) throw new Error(`The other computer would not take the code: ${await res.text()}`);
}

/** Every request carries the true time, because the other computer cannot know it. */
async function* stream(path: string, body: object, base = BASE): AsyncGenerator<RoundEvent> {
  const res = await fetch(base + path, { method: 'POST', body: JSON.stringify({ ...body, trueNow: Date.now() }) });
  if (!res.body) throw new Error('No answer from the other computer.');
  let rest = '';
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>)) {
    const lines = (rest + chunk).split('\n'); rest = lines.pop()!;
    for (const line of lines) if (line) yield JSON.parse(line) as RoundEvent;
  }
  if (rest.trim()) yield JSON.parse(rest) as RoundEvent;
}

async function finish(events: AsyncGenerator<RoundEvent>, watch?: (e: RoundEvent) => void) {
  let last: RoundEvent | undefined;
  for await (const e of events) { watch?.(e); last = e; if (e.type === 'error') throw new Error(e.message); }
  return last;
}

export async function round(req: { slug: string; repo: string; sha: string; trips?: number[]; command?: string }, watch?: (e: RoundEvent) => void): Promise<RoundReport> {
  const last = await finish(stream('/rounds', req), watch);
  if (last?.type !== 'report') throw new Error('The round ended without a report.');
  return last.report;
}

/** Runs the tests once, at a time of someone's choosing. */
export const visit = (slug: string, at: number) => stream('/visits', { slug, at });

export const days = (slug: string, from: number, count: number) => stream('/days', { slug, from, days: count });

/** Strangers' code goes to a different computer, one with nothing on it and no way out. */
export const line = (code: string) => stream('/lines', { code }, SCRATCH);

export async function readFiles(slug: string, paths: string[]): Promise<FileRead[]> {
  const res = await fetch(`${BASE}/files`, { method: 'POST', body: JSON.stringify({ slug, paths }) });
  if (!res.ok) throw new Error(await res.text());
  return await res.json() as FileRead[];
}

export async function repair(req: RepairRequest, watch?: (e: RoundEvent) => void): Promise<{ ok: boolean; checks: { at: number; passed: number; failed: number }[]; broken: TestResult[] }> {
  const last = await finish(stream('/repairs', req), watch);
  if (last?.type !== 'repair') throw new Error('The fix was not checked.');
  return last;
}

/** While it is on a trip its clock says where it is, not where it lives. */
export async function theirClock(): Promise<{ now: number; livesAheadDays: number; travelling: boolean }> {
  return await (await fetch(`${BASE}/clock`, { signal: AbortSignal.timeout(20_000) })).json() as { now: number; livesAheadDays: number; travelling: boolean };
}
