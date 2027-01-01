/**
 * One round: the same tests, on the same disk, with only the clock changed.
 *
 * 1. Run everything today. Tests that already fail are left out.
 * 2. Run everything ahead. Tests that newly fail are suspects.
 * 3. Run the suspects again in both places. Only a clean repeat counts.
 * 4. Find the moment each one starts failing, then look beyond it.
 */
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ClockMoved, type MachineClock } from './clock.ts';
import { findCulprit } from './culprit.ts';
import { datesIn, pin } from './moment.ts';
import type { Suite } from './suites.ts';
import type { Finding, Outcome, RepairResult, RoundEvent, RoundReport, TestResult } from '../types.ts';

const DAY = 86_400_000;
/** Suites quicker than this are also run on every day along the way. */
const QUICK_MS = 20_000;
const CELL = join(import.meta.dirname, 'cell.sh');
export const REPORTERS = join(import.meta.dirname, 'reporters');

export interface RoundOptions {
  repo: string; folder?: string; sha: string; dir: string; workRoot: string;
  suite: Suite; clock: MachineClock;
  /** How many days ahead the agent lives. */
  livesAhead: number;
  /** Further days to visit, beyond where it lives. */
  trips: number[];
  timeoutSec: number;
  tz?: string;
  emit: (e: RoundEvent) => void;
}

interface Run { at: number; results: Map<string, TestResult>; ms: number }

export function cell(net: 'online' | 'offline', dir: string, out: string, seconds: number, argv: string[], tz = 'UTC') {
  return new Promise<{ code: number; output: string }>((resolve, reject) => {
    const child = spawn('sudo', ['-n', `TC_TZ=${tz}`, `TC_PATH=${process.env.PATH}`, `TC_REPORTERS=${REPORTERS}`, 'sh', CELL, net, dir, out, String(seconds), ...argv], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = []; let size = 0;
    const keep = (b: Buffer) => { if (size < 64e6) { chunks.push(b); size += b.length; } };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, output: Buffer.concat(chunks).toString('utf8') }));
  });
}

/** Runs the suite at a chosen time, retrying if anything else moved the clock. */
function runner(o: Pick<RoundOptions, 'dir' | 'workRoot' | 'suite' | 'clock' | 'timeoutSec' | 'tz' | 'emit'>, edits: { path: string; content: string }[] = []) {
  const counter = { runs: 0 };
  const runAt = async (at: number, why: string, only?: TestResult[]): Promise<Run> => {
    const out = join(o.workRoot, 'out');
    for (let attempt = 1; ; attempt++) {
      rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
      chmodSync(out, 0o777); // the code being tested runs as another user, and umask would block it
      for (const e of edits) { const to = join(out, 'edits', e.path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, e.content); }
      // Edits go into the throwaway layer, so trying a fix never changes the checkout.
      const argv = o.suite.command(only);
      const command = edits.length ? ['sh', '-c', 'cp -r "$TC_OUT/edits/." . && exec "$@"', 'edited', ...argv] : argv;
      o.emit({ type: 'clock', at, why });
      const t0 = process.hrtime.bigint();
      try {
        const done = await o.clock.during(at, () => cell('offline', o.dir, out, o.timeoutSec, command, o.tz));
        counter.runs++;
        const ms = Number((process.hrtime.bigint() - t0) / 1_000_000n);
        const list = o.suite.parse({ outDir: out, repo: o.dir, ...done });
        const failing = list.filter((r) => r.outcome === 'fail').map((r) => r.id);
        o.emit({ type: 'run', at, ms, passed: list.filter((r) => r.outcome === 'pass').length, failed: failing.length, failing: failing.slice(0, 20) });
        if (!list.length) throw new Error(`The tests produced no results.\n${done.output.slice(-1500)}`);
        return { at, results: new Map(list.map((r) => [r.id, r])), ms };
      } catch (e) {
        if (e instanceof ClockMoved && attempt < 3) continue;
        throw e;
      }
    }
  };
  return { runAt, counter };
}

/** One run at one time, for a visitor who wants to see for themselves. */
export async function visit(o: Omit<RoundOptions, 'livesAhead' | 'trips' | 'repo' | 'sha'>, at: number): Promise<void> {
  await runner(o).runAt(at, 'your choice');
}

/** Compare the same instant in two separate throwaway layers. An unrelated
 * historical failure may remain, but no newly failing or lost pass is allowed. */
export function compareRepair(before: ReadonlyMap<string, TestResult>, after: ReadonlyMap<string, TestResult>, targets: string[]) {
  const required = new Set(targets);
  for (const [id, row] of before) if (row.outcome === 'pass') required.add(id);
  const broken = new Map<string, TestResult>();
  for (const id of required) {
    const next = after.get(id);
    if (next?.outcome !== 'pass') broken.set(id, next ?? { id, outcome: 'fail', message: 'This test no longer runs.' });
  }
  for (const [id, row] of before) {
    if (row.outcome === 'fail' && (!after.has(id) || after.get(id)?.outcome === 'skip'))
      broken.set(id, {id, outcome: 'fail', message: 'A failing test was removed or skipped.'});
  }
  for (const [id, row] of after) {
    if (row.outcome === 'fail' && before.get(id)?.outcome !== 'fail') broken.set(id, row);
  }
  return [...broken.values()];
}

type RunAt = (at: number, why: string) => Promise<Run>;
const counts = (run: Run) => {
  const rows = [...run.results.values()];
  const count = (k: Outcome) => rows.filter(r => r.outcome === k).length;
  return { passed: count('pass'), failed: count('fail'), skipped: count('skip') };
};

export async function verifyRepair(times: number[], targets: string[], original: RunAt, candidate: RunAt): Promise<RepairResult> {
  if (!times.length || !targets.length || !times.every(Number.isFinite)) throw new Error('A repair requires valid times and test IDs.');
  const checks: RepairResult['checks'] = [], broken = new Map<string, TestResult>();
  for (const at of new Set(times)) {
    const before = await original(at, 'baseline without the change');
    if (!before.results.size) throw new Error('Missing comparison suite.');
    let run: Run;
    try { run = await candidate(at, 'with the change'); } catch (e) {
      if (e instanceof ClockMoved) throw e;
      return { ok: false, checks, broken: targets.map(id => ({ id, outcome: 'fail', message: (e as Error).message })) };
    }
    const lost = compareRepair(before.results, run.results, targets);
    for (const row of lost) if (!broken.has(row.id)) broken.set(row.id, row);
    checks.push({ at, ...counts(run), baseline: counts(before), regressions: lost.length });
  }
  return { ok: broken.size === 0, checks, broken: [...broken.values()] };
}

export async function repair(o: Omit<RoundOptions, 'livesAhead' | 'trips' | 'repo' | 'sha'>, req: { edits: { path: string; content: string }[]; tests: string[]; at: number[] }): Promise<RepairResult> {
  return verifyRepair([o.clock.trueNow(), ...req.at], req.tests, runner(o).runAt, runner(o, req.edits).runAt);
}

/** Lives through a stretch of days, one run at noon on each. */
export async function live(o: Omit<RoundOptions, 'livesAhead' | 'trips' | 'repo' | 'sha'>, from: number, days: number): Promise<void> {
  const { runAt } = runner({ ...o, emit: () => {} });
  for (let i = 0; i < days; i++) {
    const at = from + i * DAY, all = [...(await runAt(at, '')).results.values()];
    o.emit({ type: 'day', at, passed: all.filter((r) => r.outcome === 'pass').length, failed: all.filter((r) => r.outcome === 'fail').length });
  }
}

/**
 * How many days it is to the next 29 February. Some code is wrong on that one day and no other, and
 * trips of a fixed length only ever land on it by luck: 425 days found it on 31 December 2026, and
 * walked straight past it the morning after.
 */
export function toLeapDay(now: number): number {
  const today = Math.floor(now / DAY);
  for (let year = new Date(now).getUTCFullYear(); ; year++) {
    const day = Date.UTC(year, 1, 29) / DAY;
    if (new Date(day * DAY).getUTCMonth() === 1 && day > today) return day - today;
  }
}

export async function round(o: RoundOptions): Promise<RoundReport> {
  const started = process.hrtime.bigint();
  const trueNow = o.clock.trueNow();
  const { runAt, counter } = runner(o);
  const outcome = (r: Run, id: string): Outcome => r.results.get(id)?.outcome ?? 'skip';

  const home = await runAt(o.clock.trueNow(), 'today, to compare');
  const healthy = new Set([...home.results.values()].filter((r) => r.outcome === 'pass').map((r) => r.id));
  if (!healthy.size) throw new Error('No tests pass today, so there is nothing to compare.');

  const findings: Finding[] = [];
  const unstable = new Set<string>();
  let previous = home, lived: Run | undefined;

  // Some bugs only bite on a Saturday or on the 1st. Jumping straight to next week
  // would step over them, so a quick suite walks there one day at a time.
  const onTheWay = home.ms < QUICK_MS ? Array.from({ length: Math.max(0, o.livesAhead - 1) }, (_, i) => i + 1) : [];
  const further = [...new Set([...o.trips, toLeapDay(trueNow)])].filter((d) => d > o.livesAhead).sort((a, b) => a - b), stops = [...onTheWay, o.livesAhead, ...further];

  for (const days of stops) {
    const why = days === o.livesAhead ? 'where it lives' : days < o.livesAhead ? 'on the way there' : 'a trip further on';
    const far = await runAt(o.clock.trueNow() + days * DAY, why);
    if (days === o.livesAhead) lived = far;
    // Something that broke for good is done with. Something that broke for a day may yet break for good.
    const done = new Set([...findings.filter((f) => f.shape === 'for-good').map((f) => f.test.id), ...unstable]), passing = new Set(findings.filter((f) => f.shape === 'some-days').map((f) => f.test.id));
    const suspects = [...healthy].filter((id) => outcome(far, id) === 'fail' && !done.has(id) && (!passing.has(id) || outcome(previous, id) === 'pass')).map((id) => far.results.get(id)!);
    if (suspects.length) {
      const again = await runAt(far.at, 'does it fail again?', suspects);
      const today = await runAt(o.clock.trueNow(), 'does it still pass today?', suspects);
      const solid = suspects.filter((s) => outcome(again, s.id) === 'fail' && outcome(today, s.id) === 'pass');
      for (const s of suspects) if (!solid.includes(s)) unstable.add(s.id);

      const seen: Run[] = [previous, far, again];
      for (const test of solid) {
        const probed = () => seen.filter((r) => outcome(r, test.id) !== 'skip').map((r) => ({ at: r.at, outcome: outcome(r, test.id) }));
        const hi = Math.min(...probed().filter((p) => p.outcome === 'fail').map((p) => p.at));
        const lo = Math.max(home.at, ...probed().filter((p) => p.outcome === 'pass' && p.at < hi).map((p) => p.at));
        const source = test.file && existsSync(join(o.dir, test.file)) ? safeRead(join(o.dir, test.file)) : '';
        const moment = await pin(lo, hi, async (at) => {
          const r = await runAt(at, 'finding the moment', solid); seen.push(r);
          return outcome(r, test.id);
        }, { slackMs: again.ms, hints: datesIn(source + (test.message ?? '')) });
        o.emit({ type: 'moment', test: test.id, moment });

        for (const later of [1, 3, 40]) {
          const at = moment.before + later * DAY;
          if (!seen.some((r) => Math.abs(r.at - at) < DAY / 4 && outcome(r, test.id) !== 'skip')) seen.push(await runAt(at, 'and after that?', solid));
        }
        const after = probed().filter((p) => p.at >= moment.before), shape = after.some((p) => p.outcome === 'pass') ? 'some-days' : 'for-good';
        if (passing.has(test.id) && shape === 'some-days') continue; // the same bad day, come round again
        const culprit = findCulprit(o.dir, test.file, moment, again.results.get(test.id)?.message ?? test.message);
        findings.push({
          ...(culprit ? { culprit } : {}),
          test: { ...test, message: again.results.get(test.id)?.message ?? test.message },
          moment, shape,
          probes: probed().sort((a, b) => a.at - b.at),
        });
      }
    }
    previous = far;
  }

  const count = (r: Run) => {
    const all = [...r.results.values()], n = (k: Outcome) => all.filter((x) => x.outcome === k).length;
    return { passed: n('pass'), failed: n('fail'), skipped: n('skip') };
  };
  return {
    repo: o.repo, ...(o.folder ? { folder: o.folder } : {}), sha: o.sha, suite: o.suite.name, trueNow, aheadAt: lived!.at,
    home: count(home), ahead: count(lived!), findings, unstable: [...unstable],
    runs: counter.runs, ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
  };
}

function safeRead(path: string): string { try { return readFileSync(path, 'utf8'); } catch { return ''; } }
