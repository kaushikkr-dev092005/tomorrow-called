/**
 * Two doors into one program.
 *
 *   8080  public: read the messages, and send the traveller to a date.
 *   8081  the owner's desk: watch repositories, draft fixes, open pull requests.
 *
 * Fly signs the owner in before a request reaches the desk, so there is no
 * password here to leak. Nothing on the public door can spend money, write to
 * GitHub or choose what code runs.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { Agent, listen, speech } from './agent.ts';
import * as ahead from './ahead.ts';
import { connected } from './connectors.ts';
import { dateIn } from './heard.ts';
import { Limiter } from './limiter.ts';
import { Store, type Message } from './store.ts';
import { streamEvents } from '../stream.ts';
import type { RoundEvent } from '../types.ts';

const DATA = process.env.TC_DATA ?? join(import.meta.dirname, '../../data');
const WEB = join(import.meta.dirname, '../web');
const LAST_STOP = Date.UTC(2040, 0, 1), DAY = 86_400_000;
const store = new Store(DATA), agent = new Agent(store);
const visits = new Limiter({ perCaller: 15, everyMs: 60_000, perDay: 1500, waiting: 6 });
/** Speech costs money, so calls have a smaller allowance of their own. */
const calls = new Limiter({ perCaller: 4, everyMs: 60_000, perDay: 300, waiting: 2 });
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png' };
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" };

/** Asking the traveller for its clock wakes it, so ask rarely and remember how far ahead it was. */
let reading: { lead: number; at: number } | undefined;
async function theirTime(): Promise<number | undefined> {
  if (!reading || Date.now() - reading.at > 10 * 60_000) {
    try {
      const c = await ahead.theirClock();
      if (c.travelling) return Date.now() + c.livesAheadDays * DAY;
      reading = { lead: c.now - Date.now(), at: Date.now() };
    } catch { return undefined; }
  }
  return Date.now() + reading.lead;
}

const publicMessage = (m: Message, confirmedBy?: string) => ({
  ...m, confirmedBy, fix: m.fix && { cause: m.fix.cause, summary: m.fix.summary, checks: m.fix.checks, pullRequest: m.fix.pullRequest },
  findings: m.findings.map((f) => ({ id: f.test.id, message: f.test.message?.split('\n').slice(0, 6).join('\n'), moment: f.moment, culprit: f.culprit, shape: f.shape, probes: f.probes })),
});

/** Visitors may only run projects the owner has put on show. */
const openTo = (repo: unknown) => store.latestRounds().find((r) => r.repo === repo) && store.watched().find((w) => w.shown && w.name.toLowerCase() === String(repo).toLowerCase());

async function publicDoor(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://here');
  if (req.method === 'GET' && url.pathname === '/api/state') {
    const shown = new Map(store.watched().filter((w) => w.shown).map((w) => [w.name.toLowerCase(), w]));
    const inView = <T extends { repo: string }>(xs: T[]) => xs.filter((x) => shown.has(x.repo.toLowerCase()));
    return json(res, {
      years: inView(store.years()), voice: (await connected()).has('deepgram'),
      now: Date.now(), there: await theirTime(),
      messages: inView(store.messages()).map((m) => publicMessage(m, shown.get(m.repo.toLowerCase())?.confirmedBy)),
      rounds: inView(store.latestRounds()).map((r) => ({ repo: r.repo, sha: r.sha, suite: r.suite, at: r.trueNow, aheadAt: r.aheadAt, passed: r.home.passed, found: r.findings.length, runs: r.runs, ms: r.ms })),
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/call') {
    const open = openTo(url.searchParams.get('repo')), type = String(req.headers['content-type']).split(';')[0]!;
    if (!open || !/^audio\/(webm|ogg|mp4)$/.test(type)) return json(res, { message: 'That call could not be connected.' }, 400);
    const pass = calls.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    const audio = await bytes(req, 600_000);
    return events(res, async (emit) => {
      const said = await listen(audio, type), at = dateIn(said, Date.now());
      const reach = at !== undefined && at >= Date.now() - DAY && at <= LAST_STOP ? at : undefined;
      emit({ type: 'heard', text: said, ...(reach === undefined ? {} : { at: reach }) });
      if (reach === undefined) return;
      for await (const e of ahead.visit(ahead.slugOf(open.name), reach)) {
        emit(e);
        if (e.type !== 'run') continue;
        const day = new Date(reach).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        const answer = e.failed ? `It's ${day} here, and ${e.failed} ${e.failed === 1 ? 'test fails' : 'tests fail'}. ${e.passed} still pass.` : `It's ${day} here, and all ${e.passed} tests pass. You're fine.`;
        emit({ type: 'voice', mp3: (await speech(answer)).toString('base64') });
      }
    }).finally(pass.leave);
  }
  if (req.method === 'POST' && url.pathname === '/api/visit') {
    const { repo, at } = JSON.parse(await text(req)) as { repo: string; at: number };
    const open = openTo(repo);
    if (!open) return json(res, { message: 'Visitors can only use the projects listed here.' }, 403);
    if (!Number.isFinite(at) || at < Date.now() - DAY || at > LAST_STOP) return json(res, { message: 'Pick a date between today and the end of 2039.' }, 400);
    const pass = visits.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    return events(res, async (emit) => { for await (const e of ahead.visit(ahead.slugOf(open.name), at)) emit(e.type === 'error' ? { type: 'error', message: 'That trip did not work. Please try again.' } : e); }).finally(pass.leave);
  }
  if (req.method === 'POST' && url.pathname === '/api/line') {
    const { code } = JSON.parse(await text(req)) as { code: string };
    if (typeof code !== 'string' || !code.trim() || code.length > 300) return json(res, { message: 'Write one line, up to 300 characters.' }, 400);
    const pass = visits.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    return events(res, async (emit) => { for await (const e of ahead.line(code)) emit(e.type === 'error' ? { type: 'error', message: 'That did not work. Please try again.' } : e); }).finally(pass.leave);
  }
  if (req.method === 'GET' && url.pathname.startsWith('/voice/')) return file(res, join(DATA, 'voice'), url.pathname.slice(7));
  if (req.method === 'GET' && !url.pathname.startsWith('/desk')) return file(res, WEB, url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
  res.writeHead(404, SAFE).end('Not found');
}

async function desk(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://desk');
  if (req.method === 'GET') {
    if (url.pathname === '/api/desk') return json(res, { watched: store.watched(), messages: store.messages(), rounds: store.latestRounds().map(({ repo, trueNow, findings, home, ms }) => ({ repo, trueNow, found: findings.length, passed: home.passed, ms })), years: store.years().map(({ repo, year }) => ({ repo, year })), connectors: [...(await connected()).keys()] });
    return file(res, WEB, url.pathname === '/' ? 'desk.html' : url.pathname.slice(1));
  }
  // The owner's browser is signed in, so another site must not be able to press these buttons.
  // A custom header cannot be sent across sites without permission this server never gives.
  if (req.headers['x-desk'] !== 'yes') return json(res, { message: 'Missing header.' }, 403);
  const body = JSON.parse((await text(req)) || '{}') as { name: string; trips?: number[]; command?: string; shown?: boolean; confirmedBy?: string; id: string; year?: number };

  if (url.pathname === '/api/watch') { store.watch({ name: body.name, trips: body.trips ?? [30, 120, 365], shown: body.shown ?? false, ...(body.command ? { command: body.command } : {}), ...(body.confirmedBy ? { confirmedBy: body.confirmedBy } : {}) }); return json(res, { ok: true }); }
  if (url.pathname === '/api/unwatch') { store.unwatch(body.name); return json(res, { ok: true }); }
  if (url.pathname === '/api/round') {
    const list = store.watched().filter((w) => !body.name || w.name === body.name);
    return events(res, async (emit) => {
      for (const w of list) await agent.round(w, emit).catch((e: Error) => emit({ type: 'error', message: `${w.name}: ${e.message}` }));
    });
  }
  if (url.pathname === '/api/year') return events(res, async (emit) => { await agent.year(body.name, body.year ?? new Date().getUTCFullYear() + 1, emit); });
  if (url.pathname === '/api/fix') return events(res, async (emit) => { await agent.fix(body.id, emit); });
  if (url.pathname === '/api/pull-request') return json(res, { url: await agent.openPullRequest(body.id) });
  res.writeHead(404, SAFE).end();
}

function serve(port: number, handler: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>) {
  createServer((req, res) => {
    handler(req, res).catch((e: Error) => {
      console.error(req.method, req.url, e.message);
      if (res.headersSent) return void res.end();
      json(res, { message: port === 8081 ? e.message : 'Something went wrong.' }, 500);
    });
  }).listen(port, '0.0.0.0', () => console.log(`here: listening on ${port}`));
}

const events = (res: ServerResponse, work: (emit: (e: RoundEvent) => void) => Promise<void>) => streamEvents(res, work, { headers: SAFE });

async function file(res: ServerResponse, root: string, name: string) {
  const path = normalize(join(root, decodeURIComponent(name)));
  const type = TYPES[extname(path)];
  if (!path.startsWith(root + sep) || !type) return void res.writeHead(404, SAFE).end('Not found');
  try {
    const body = await readFile(path);
    res.writeHead(200, { ...SAFE, 'content-type': type, 'content-length': body.length, 'cache-control': /woff2|mp3/.test(type + path) ? 'public, max-age=604800' : 'no-cache' }).end(body);
  } catch { res.writeHead(404, SAFE).end('Not found'); }
}

const caller = (req: IncomingMessage) => String(req.headers['fly-client-ip'] ?? req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0]!.trim();
const json = (res: ServerResponse, value: unknown, status = 200) => { res.writeHead(status, { ...SAFE, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value)); };
const bytes = async (req: IncomingMessage, max: number) => { const parts: Buffer[] = []; let n = 0; for await (const c of req) { parts.push(c as Buffer); n += (c as Buffer).length; if (n > max) throw new Error('Too large.'); } return Buffer.concat(parts); };
const text = async (req: IncomingMessage) => { let s = ''; for await (const c of req) { s += c; if (s.length > 100_000) throw new Error('Too large.'); } return s; };

serve(Number(process.env.PORT ?? 8080), publicDoor);
serve(Number(process.env.DESK_PORT ?? 8081), desk);
