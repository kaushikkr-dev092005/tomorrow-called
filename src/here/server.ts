/**
 * Two doors into one program.
 *
 *   8080  public: answer the telephone, dial a date, look through the window.
 *   8081  the owner's desk: watch repositories, have things mended, open pull requests.
 *
 * Fly signs the owner in before a request reaches the desk, so there is no
 * password here to leak. Nothing on the public door can write to GitHub, spend
 * money on a model, or choose what runs next to the owner's code.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { callTarget } from './call-target.ts';
import { Agent } from './agent.ts';
import * as ahead from './ahead.ts';
import { connected } from './connectors.ts';
import { Files } from './files.ts';
import { dateIn } from './heard.ts';
import { Limiter } from './limiter.ts';
import { keyOf, Store, titleOf, type Incoming, type Message } from './store.ts';
import { bakery, hello, tests, type Tests } from './talk.ts';
import { canThink } from './think.ts';
import { canSpeak, listen, say } from './voice.ts';
import { streamEvents } from '../stream.ts';
import type { RoundEvent, ShopWindow } from '../types.ts';

const DATA = process.env.TC_DATA ?? join(import.meta.dirname, '../../data');
const WEB = join(import.meta.dirname, '../web');
const LAST_STOP = Date.UTC(2040, 0, 1), DAY = 86_400_000;
const store = new Store(DATA), agent = new Agent(store);
const page = new Files(WEB, (name) => name.startsWith('desk')), desk = new Files(WEB);
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'microphone=(self)', 'content-security-policy': "default-src 'self'; img-src 'self' data:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };

const lines = new Limiter({ perCaller: 15, everyMs: 60_000, perDay: 2000, waiting: 6 });
/** Speech costs money, so telephone calls have an allowance of their own. */
const calls = new Limiter({ perCaller: 10, everyMs: 60_000, perDay: 700, waiting: 4 });
const looks = new Limiter({ perCaller: 900, everyMs: 60_000, perDay: 80_000, waiting: 12 });

/** How far ahead it lives, as it last said itself. Asking wakes it, so nobody is made to wait for the answer. */
let lead = 7 * DAY, askedAt = 0;
function refreshLead() {
  if (Date.now() - askedAt < 10 * 60_000) return;
  askedAt = Date.now();
  ahead.theirClock().then((c) => { lead = c.travelling ? c.livesAheadDays * DAY : c.now - Date.now(); }, () => { askedAt = 0; });
}

/** What it says when it rings names a day, so it has to be made again when that day has passed. */
let preparing = false;
function freshCall(): Incoming | undefined {
  const call = store.note<Incoming>('incoming'), day = (t: number) => Math.floor(t / DAY);
  if ((!call || day(call.from) !== day(Date.now() + 7 * DAY)) && !preparing) { preparing = true; agent.prepareCall().catch((e: Error) => console.error('call:', e.message)).finally(() => { preparing = false; }); }
  return call && day(call.from) === day(Date.now() + 7 * DAY) ? call : undefined;
}

/** Visitors may only call about projects the owner has put on show. */
const shown = () => new Map(store.watched().filter((w) => w.shown).map((w) => [keyOf(w), w]));

const publicMessage = (m: Message, confirmedBy?: string) => ({
  id: m.id, repo: m.repo, project: m.project, sha: m.sha, calledAt: m.calledAt, calledFrom: m.calledFrom, breaksAt: m.breaksAt, text: m.text, confirmedBy,
  fix: m.fix && { verifiedSha: m.fix.verifiedSha,
    // Numeric observations only. Never publish model prompts, rejected edits, stderr or refusal text.
    attempts: m.repo.endsWith('/tomorrow-called/shop') ? m.fix.attempts : undefined, summary: m.fix.summary, changes: m.fix.changes, checks: m.fix.checks, refused: m.fix.refused, model: m.fix.model, pullRequest: m.fix.pullRequest },
  findings: m.findings.map((f) => ({ id: f.test.id, moment: f.moment, culprit: f.culprit, shape: f.shape })),
});

/** The bakery looks the same all day, so people dragging past the same days can share what was seen. */
const seen = new Map<string, { at: number; view: ShopWindow }>();
async function look(day: number, mended: boolean, fresh: boolean): Promise<ShopWindow> {
  const key = `${day}|${mended}`, old = seen.get(key);
  if (!mended && !fresh && old && Date.now() - old.at < 10 * 60_000) return old.view;
  const view = await ahead.shop(day, mended);
  if (seen.size > 6000) seen.clear();
  seen.set(key, { at: Date.now(), view });
  return view;
}

const dayOf = (text: string | null) => { const t = /^\d{4}-\d\d-\d\d$/.test(text ?? '') ? Date.parse(`${text}T12:00:00Z`) : NaN; return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === text ? t : undefined; };
const reachable = (t: number) => t >= Date.now() - DAY && t <= LAST_STOP;

/** Rings a day: goes there, looks around, and says what it sees while it is still looking. */
async function call(day: number, key: string | undefined, emit: (e: RoundEvent) => void) {
  const now = Date.now(), { watched: w, at, hit } = callTarget(shown(), store.messages(), day, key);
  const speak = await canSpeak();

  const view = await ahead.shop(at);
  emit({ type: 'shop', at, view });
  const saying: Promise<void>[] = [];
  let turn: Promise<unknown> = Promise.resolve();
  /** Every sentence starts being made at once, and they are handed over in order. */
  const speakUp = (text: string) => {
    const made = speak ? say(store.said, 'agent', text).then((s) => s.mp3.toString('base64'), (e: Error) => { console.error('voice:', e.message); return undefined; }) : Promise.resolve(undefined);
    const mine = turn.then(async () => { const mp3 = await made; emit({ type: 'say', text, ...(mp3 ? { mp3 } : {}) }); });
    turn = mine; saying.push(mine);
  };
  speakUp(hello(at, now));
  const shopLines = bakery(view, at);
  let seenTests: Tests | undefined;
  for await (const e of ahead.visit(ahead.slugOf(w.name, w.folder), at)) {
    if (e.type === 'error') throw new Error(e.message);
    if (e.type === 'run') {
      const result = { ...e, project: titleOf(w) };
      emit(result);
      seenTests = { project: result.project, passed: e.passed, failed: e.failed,
        ...(hit && e.failed && at - hit.breaksAt === 60_000 ? { since: hit.breaksAt } : {}) };
    }
  }
  if (seenTests) speakUp(tests(seenTests, at));
  for (const line of shopLines) speakUp(line);
  await Promise.all(saying);
}

async function publicDoor(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://here'), path = url.pathname;
  if (req.method === 'GET' && path === '/api/state') {
    refreshLead();
    const open = shown(), inView = <T extends { repo: string }>(xs: T[]) => xs.filter((x) => open.has(x.repo));
    return json(res, {
      now: Date.now(), lead, incoming: freshCall(), voice: await canSpeak(),
      messages: inView(store.messages()).map((m) => publicMessage(m, open.get(m.repo)?.confirmedBy)),
      rounds: inView(store.latestRounds()).map((r) => ({ repo: r.repo, project: titleOf(open.get(r.repo)!), sha: r.sha, at: r.trueNow, passed: r.home.passed, found: r.findings.length, runs: r.runs, ms: r.ms })),
      years: inView(store.years()).map((y) => ({ ...y, project: titleOf(open.get(y.repo)!) })),
    });
  }
  if (req.method === 'GET' && path === '/api/window') {
    const day = url.searchParams.get('day') === 'today' ? Date.now() : dayOf(url.searchParams.get('day'));
    if (day === undefined || !reachable(day)) return json(res, { message: 'Pick a date between today and the end of 2039.' }, 400);
    const pass = looks.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    const t0 = performance.now(), today = url.searchParams.get('day') === 'today';
    try { const view = await look(today ? Math.floor(day / 600_000) * 600_000 : day, url.searchParams.get('mended') === '1', url.searchParams.get('live') === '1'); return json(res, { at: day, view, ms: Math.round(performance.now() - t0) }); } finally { pass.leave(); }
  }
  if (req.method === 'POST' && path === '/api/call') {
    const { day, repo } = JSON.parse(await text(req)) as { day: string; repo?: string }, t = dayOf(day);
    if (t === undefined || !reachable(t)) return json(res, { message: 'That date can’t be reached.' }, 400);
    const pass = calls.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    return events(res, (emit) => call(t, repo, emit)).finally(pass.leave);
  }
  if (req.method === 'POST' && path === '/api/hear') {
    const type = String(req.headers['content-type']).split(';')[0]!;
    if (!/^audio\/(webm|ogg|mp4|wav)$/.test(type) || !(await canSpeak())) return json(res, { message: 'The operator can’t hear that.' }, 400);
    const pass = calls.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    try {
      const said = await listen(await bytes(req, 600_000), type), at = dateIn(said, Date.now());
      return json(res, { said, ...(at === undefined ? {} : { day: new Date(at).toISOString().slice(0, 10) }) });
    } finally { pass.leave(); }
  }
  if (req.method === 'POST' && path === '/api/line') {
    const { code } = JSON.parse(await text(req)) as { code: string };
    if (typeof code !== 'string' || !code.trim() || code.length > 300) return json(res, { message: 'Write one line, up to 300 characters.' }, 400);
    const pass = lines.enter(caller(req));
    if (typeof pass === 'string') return json(res, { message: pass }, 429);
    return events(res, async (emit) => { for await (const e of ahead.line(code)) emit(e.type === 'error' ? { type: 'error', message: 'That did not work. Please try again.' } : e); }).finally(pass.leave);
  }
  // Anything it has said can be asked for again, because a page may have been open since before it changed its mind.
  if (req.method === 'GET' && /^\/said\/[0-9a-f]{20}\.mp3$/.test(path)) {
    const mp3 = await readFile(join(store.said, path.slice(6))).catch(() => undefined);
    if (mp3) return void res.writeHead(200, { ...SAFE, 'content-type': 'audio/mpeg', 'content-length': mp3.length, 'cache-control': 'public, max-age=86400' }).end(mp3);
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && page.send(req, res, path.slice(1), SAFE)) return;
  res.writeHead(404, SAFE).end('Not found');
}

async function ownersDoor(req: IncomingMessage, res: ServerResponse) {
  const path = new URL(req.url ?? '/', 'http://desk').pathname;
  if (req.method === 'GET') {
    if (path === '/api/desk') return json(res, {
      watched: store.watched().map((w) => ({ ...w, key: keyOf(w), title: titleOf(w) })), messages: store.messages(), rounds: store.latestRounds().map(({ repo, trueNow, findings, home, ms }) => ({ repo, trueNow, found: findings.length, passed: home.passed, ms })),
      years: store.years().map(({ repo, year }) => ({ repo, year })), connectors: [...(await connected()).keys()], canThink: await canThink(),
    });
    if (desk.send(req, res, path === '/' ? 'desk.html' : path.slice(1), SAFE)) return;
    return void res.writeHead(404, SAFE).end('Not found');
  }
  // The owner's browser is signed in, so another site must not be able to press these buttons.
  // A custom header cannot be sent across sites without permission this server never gives.
  if (req.headers['x-desk'] !== 'yes') return json(res, { message: 'Missing header.' }, 403);
  const body = JSON.parse((await text(req)) || '{}') as { key?: string; name: string; folder?: string; title?: string; trips?: number[]; command?: string; shown?: boolean; confirmedBy?: string; year?: number };
  const some = store.watched().filter((w) => !body.key || keyOf(w) === body.key);

  switch (path) {
    case '/api/watch': {
      const { name, folder, title, command, confirmedBy } = body;
      store.watch({ name, trips: body.trips ?? [30, 120, 365], shown: body.shown ?? false, ...(folder ? { folder } : {}), ...(title ? { title } : {}), ...(command ? { command } : {}), ...(confirmedBy ? { confirmedBy } : {}) });
      return json(res, { ok: true });
    }
    case '/api/unwatch': store.unwatch(body.key!); return json(res, { ok: true });
    case '/api/round': return events(res, async (emit) => { for (const w of some) await agent.round(w, emit).catch((e: Error) => emit({ type: 'error', message: `${keyOf(w)}: ${e.message}` })); });
    case '/api/year': return events(res, (emit) => agent.year(body.key!, body.year ?? new Date().getUTCFullYear() + 1, emit));
    case '/api/mend': return events(res, (emit) => agent.mend(body.key!, emit));
    case '/api/pull-request': return json(res, { url: await agent.openPullRequest(body.key!) });
  }
  res.writeHead(404, SAFE).end();
}

function serve(port: number, handler: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>, tellWhy: boolean) {
  createServer((req, res) => {
    handler(req, res).catch((e: Error) => {
      console.error(req.method, req.url, e.message);
      if (res.headersSent) return void res.end();
      json(res, { message: tellWhy ? e.message : 'Something went wrong.' }, 500);
    });
  }).listen(port, '0.0.0.0', () => console.log(`here: listening on ${port}`));
}

const events = (res: ServerResponse, work: (emit: (e: RoundEvent) => void) => Promise<void>) => streamEvents(res, work, { headers: SAFE });
const caller = (req: IncomingMessage) => String(req.headers['fly-client-ip'] ?? req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0]!.trim();
const json = (res: ServerResponse, value: unknown, status = 200) => { res.writeHead(status, { ...SAFE, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value)); };
const bytes = async (req: IncomingMessage, max: number) => { const parts: Buffer[] = []; let n = 0; for await (const c of req) { parts.push(c as Buffer); n += (c as Buffer).length; if (n > max) throw new Error('Too large.'); } return Buffer.concat(parts); };
const text = async (req: IncomingMessage) => (await bytes(req, 100_000)).toString('utf8');

serve(Number(process.env.PORT ?? 8080), publicDoor, false);
serve(Number(process.env.DESK_PORT ?? 8081), ownersDoor, true);
