/** Talks to the computer that lives in the future, over Fly's private network. */
import type { FileRead, RepairRequest, RoundEvent, RoundReport, ShopWindow, TestResult } from '../types.ts';

const BASE = process.env.TC_AHEAD_URL ?? 'http://rounds--ahead.sprite.internal';

const SCRATCH = process.env.TC_SCRATCH_URL ?? 'http://rounds--scratch.sprite.internal';

/** One name on the other computer for each thing being watched. */
export const slugOf = (repo: string, folder?: string) => [repo.toLowerCase(), folder?.toLowerCase()].filter(Boolean).join('--').replaceAll('/', '--');

/**
 * Asks again if the line drops before there is any answer, for up to about eight seconds. A computer
 * that jumps three years ahead can look as if nobody has used it for three years, and be put to
 * sleep in the middle of a visit. It wakes in about two. Nothing asked this way does harm twice.
 */
export async function ask(url: string, init: RequestInit & { body?: string } = {}, patience = 20_000, tries = 7): Promise<Response> {
  for (let i = 1; ; i++) {
    try { return await fetch(url, { ...init, signal: patience ? AbortSignal.timeout(patience) : null }); }
    catch (e) { if (i === tries || (e as Error).name === 'TimeoutError') throw e; await new Promise((r) => setTimeout(r, Math.min(2000, 100 * 2 ** i))); }
  }
}

/**
 * Sends a project's code. The other computer may be asleep, or be put to sleep at any moment, and an
 * upload that is under way then is cut off. So all of it is fetched first, which makes sending it a
 * matter of a quarter of a second, and it is sent again for as long as a nap could last.
 */
export async function send(slug: string, sha: string, code: ReadableStream<Uint8Array>, tries = 7): Promise<void> {
  const body = new Uint8Array(await new Response(code as BodyInit).arrayBuffer());
  for (let i = 1; ; i++) {
    let why: string;
    try {
      await theirClock();
      const res = await fetch(`${BASE}/repos/${slug}?sha=${sha}`, { method: 'PUT', body, signal: AbortSignal.timeout(60_000) });
      if (res.ok) return;
      why = await res.text();
    } catch (e) { why = (e as Error).message; }
    if (i >= tries) throw new Error(`The other computer would not take the code: ${why}`);
    await new Promise((r) => setTimeout(r, Math.min(5000, 400 * 2 ** i)));
  }
}

/** Every request carries the true time, because the other computer cannot know it. */
async function* stream(path: string, body: object, base = BASE): AsyncGenerator<RoundEvent> {
  const res = await ask(base + path, { method: 'POST', body: JSON.stringify({ ...body, trueNow: Date.now() }) }, 0);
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

export async function round(req: { slug: string; folder?: string; repo: string; sha: string; trips?: number[]; command?: string }, watch?: (e: RoundEvent) => void): Promise<RoundReport> {
  const last = await finish(stream('/rounds', req), watch);
  if (last?.type !== 'report') throw new Error('The round ended without a report.');
  return last.report;
}

/** Runs the tests once, at a time of someone's choosing. */
export const visit = (slug: string, at: number) => stream('/visits', { slug, at });

export const days = (slug: string, from: number, count: number) => stream('/days', { slug, from, days: count });

/** Strangers' code goes to a different computer, one with nothing on it and no way out. */
export const line = (code: string) => stream('/lines', { code }, SCRATCH);

/** Looks in the bakery's window on a given day. */
export async function shop(at: number, mended = false): Promise<ShopWindow> {
  const res = await ask(`${BASE}/shop`, { method: 'POST', body: JSON.stringify({ at, mended, trueNow: Date.now() }) }, 25_000);
  const view = await res.json() as ShopWindow & { type?: string; message?: string };
  if (view.type === 'error') throw new Error(view.message);
  return view;
}

export async function mendShop(edits: { path: string; content: string }[]): Promise<void> {
  const res = await fetch(`${BASE}/shop/mend`, { method: 'POST', body: JSON.stringify({ edits, trueNow: Date.now() }) });
  if (!res.ok) throw new Error(((await res.json()) as { message: string }).message);
}

export async function readFiles(slug: string, folder: string | undefined, paths: string[]): Promise<FileRead[]> {
  const res = await ask(`${BASE}/files`, { method: 'POST', body: JSON.stringify({ slug, folder, paths }) });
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
  return await (await ask(`${BASE}/clock`)).json() as { now: number; livesAheadDays: number; travelling: boolean };
}
