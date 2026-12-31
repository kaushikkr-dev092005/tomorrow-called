/** The computer that lives in the future. Private: only the `here` computer may call it. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { hostname } from 'node:os';
import { MachineClock, platformTime } from './clock.ts';
import { tryLine } from './line.ts';
import { cell, live, repair, round, visit, REPORTERS } from './round.ts';
import { detect, type Suite } from './suites.ts';
import { streamEvents } from '../stream.ts';
import type { FileRead, RepairRequest, RoundEvent } from '../types.ts';

const exec = promisify(execFile);
const PORT = Number(process.env.PORT ?? 7000);
const ROOT = process.env.TC_ROOT ?? '/srv/tomorrow';
const LIVES_AHEAD_DAYS = Number(process.env.TC_DAYS ?? 7);
/** A scratch computer runs strangers' code and nothing else. The one holding your code never does. */
const SCRATCH = process.env.TC_ROLE === 'scratch' || hostname() === 'scratch';
const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** There is one clock, so only one thing can happen at a time. */
let queue: Promise<unknown> = Promise.resolve(), jobs = 0;
const alone = <T>(work: () => Promise<T>): Promise<T> => {
  jobs++;
  const next = queue.then(work, work).finally(() => { jobs--; });
  queue = next.catch(() => {});
  return next;
};

interface RoundRequest { slug: string; repo: string; sha: string; trueNow: number; trips?: number[]; command?: string; tz?: string; timeoutSec?: number }

async function receive(slug: string, sha: string, req: IncomingMessage) {
  const dir = join(ROOT, 'repos', slug);
  await exec('sudo', ['-n', 'rm', '-rf', dir]);
  mkdirSync(dir, { recursive: true });
  const tar = spawn('tar', ['-xz', '--strip-components=1', '--no-same-owner', '-C', dir], { stdio: ['pipe', 'ignore', 'inherit'] });
  const closed = new Promise<number>((r) => tar.on('close', (c) => r(c ?? 1)));
  await pipeline(req, tar.stdin);
  if (await closed) throw new Error('The archive could not be unpacked.');
  await exec('sudo', ['-n', 'chown', '-R', 'traveller:', dir]);
  writeFileSync(join(ROOT, 'repos', `${slug}.json`), JSON.stringify({ sha, ready: false }));
}

interface Ready { dir: string; workRoot: string; suite: Suite; clock: MachineClock; timeoutSec: number; tz: string; emit: (e: RoundEvent) => void }

/** Sets a repository up if needed, does one job, and always returns to where it lives. */
async function on(body: { slug: string; sha?: string; trueNow: number; command?: string; tz?: string; timeoutSec?: number }, emit: (e: RoundEvent) => void, job: (r: Ready) => Promise<void>) {
  const dir = join(ROOT, 'repos', body.slug), metaPath = join(ROOT, 'repos', `${body.slug}.json`);
  if (!existsSync(metaPath)) throw new Error('That repository has not been sent here yet.');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { sha: string; ready: boolean; command?: string };
  const clock = new MachineClock(body.trueNow, LIVES_AHEAD_DAYS);
  const command = body.command ?? meta.command;
  const suite = detect(dir, REPORTERS, command), tz = body.tz ?? 'UTC';
  try {
    if (!meta.ready) {
      await clock.goHome();
      emit({ type: 'step', text: `Setting up (${suite.name})` });
      for (const argv of suite.prepare) {
        const r = await cell('online', dir, '/tmp', 600, argv, tz);
        if (r.code) throw new Error(`Setup failed.\n${r.output.slice(-2000)}`);
      }
      writeFileSync(metaPath, JSON.stringify({ sha: meta.sha, ready: true, ...(command ? { command } : {}) }));
    }
    await job({ dir, workRoot: join(ROOT, 'work', body.slug), suite, clock, timeoutSec: Math.min(body.timeoutSec ?? 300, 900), tz, emit });
  } finally {
    await clock.settle();
  }
}

/** Source files only, and only from inside the repository. */
function readFiles(slug: string, paths: string[]): FileRead[] {
  const root = realpathSync(join(ROOT, 'repos', slug));
  return paths.flatMap((path) => {
    try {
      const real = realpathSync(join(root, path));
      if (!real.startsWith(root + sep) || statSync(real).size > 400_000) return [];
      return [{ path: relative(root, real), content: readFileSync(real, 'utf8') }];
    } catch { return []; }
  });
}

const server = createServer((req, res) => {
  handle(req, res).catch((e: Error) => {
    if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', message: e.message }) + '\n');
  });
});

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://ahead');
  if (req.method === 'GET' && url.pathname === '/clock') return json(res, { now: Date.now(), livesAheadDays: LIVES_AHEAD_DAYS, travelling: jobs > 0 });

  if (req.method === 'POST' && url.pathname === '/lines') {
    if (!SCRATCH) throw new Error('Not on this computer.');
    const { code, trueNow } = JSON.parse(await text(req)) as { code: string; trueNow: number };
    if (typeof code !== 'string' || !code.trim() || code.length > 300 || !Number.isFinite(trueNow)) throw new Error('Bad request.');
    return reply(res, async (emit) => {
      const clock = new MachineClock(trueNow, LIVES_AHEAD_DAYS);
      try { emit({ type: 'line', ...await tryLine(code, clock, join(ROOT, 'line'), emit) }); } finally { await clock.settle(); }
    });
  }
  if (SCRATCH) return void res.writeHead(404).end();

  const repo = /^\/repos\/([^/]+)$/.exec(url.pathname)?.[1];
  if (req.method === 'PUT' && repo) {
    if (!SLUG.test(repo)) throw new Error('Bad name.');
    await alone(() => receive(repo, url.searchParams.get('sha') ?? '', req));
    return json(res, { ok: true });
  }
  if (req.method !== 'POST') return void res.writeHead(404).end();
  const body = JSON.parse(await text(req)) as RoundRequest & RepairRequest & { at: number & number[]; paths: string[]; from: number; days: number };
  if (!SLUG.test(body.slug)) throw new Error('Bad name.');
  if (url.pathname === '/files') return json(res, readFiles(body.slug, body.paths));
  if (!Number.isFinite(body.trueNow)) throw new Error('The true time is missing.');

  const began = process.hrtime.bigint();
  const kinds: Record<string, (r: Ready) => Promise<void>> = {
    '/rounds': async (r) => r.emit({ type: 'report', report: await round({ ...r, repo: body.repo, sha: body.sha, livesAhead: LIVES_AHEAD_DAYS, trips: body.trips ?? [] }) }),
    '/visits': (r) => visit(r, body.at),
    '/repairs': async (r) => r.emit({ type: 'repair', ...await repair(r, { edits: body.edits, tests: body.tests, at: body.at }) }),
  };
  if (url.pathname === '/days') {
    // A year takes many minutes, so the lock is taken a day at a time and visitors can slip in between.
    return stream(res, async (emit) => {
      for (let i = 0; i < Math.min(body.days, 366); i++) await alone(() => on({ ...body, trueNow: body.trueNow + since(began) }, emit, (r) => live(r, body.from + i * 86_400_000, 1)));
    });
  }
  const job = kinds[url.pathname];
  if (job) return reply(res, (emit) => on(body, emit, job));
  res.writeHead(404).end();
}

const since = (t: bigint) => Number((process.hrtime.bigint() - t) / 1_000_000n);

/** One job at a time, reported as it happens. */
const reply = (res: ServerResponse, work: (emit: (e: RoundEvent) => void) => Promise<void>) => stream(res, (emit) => alone(() => work(emit)));

const stream = (res: ServerResponse, work: (emit: (e: RoundEvent) => void) => Promise<void>) => streamEvents(res, work, { stopIfAlone: true });

const json = (res: ServerResponse, value: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value)); };
const text = async (req: IncomingMessage) => { let s = ''; for await (const c of req) { s += c; if (s.length > 8e6) throw new Error('Too large.'); } return s; };

mkdirSync(join(ROOT, 'repos'), { recursive: true });
const real = await platformTime();
if (real) await new MachineClock(real, LIVES_AHEAD_DAYS).settle();
server.listen(PORT, '0.0.0.0', () => console.log(`ahead: listening on ${PORT}, it is ${new Date().toISOString()} here`));
