/**
 * Takes one line of JavaScript into the future and finds when it stops being true.
 *
 * This is a stranger's code, so it runs where there is nothing to take: no
 * network, no files worth reading, no root, two seconds, on a computer whose
 * disk is thrown away when it sleeps.
 */
import { chmodSync, mkdirSync } from 'node:fs';
import type { MachineClock } from './clock.ts';
import { datesIn, pin } from './moment.ts';
import { cell, toLeapDay } from './round.ts';
import type { LineResult, Outcome, RoundEvent } from '../types.ts';

const DAY = 86_400_000;
const AHEAD = [1, 2, 3, 4, 5, 6, 7, 31, 120, 366, 1100];
/** Date literals are worth checking even if the failure only lasts a day.
 * Keep the extra work bounded for the public worker. Always visit leap day. */
export function lineStops(code: string, now: number): number[] {
  const last = Math.max(now + 1100 * DAY, Date.UTC(2038, 1, 1));
  const leap = (Math.floor(now / DAY) + toLeapDay(now)) * DAY + DAY / 2;
  const hints = datesIn(code).filter((at) => at > now && at <= last)
    .sort((a, b) => a - b).slice(0, 8);
  return [...new Set([...AHEAD.map((d) => now + d * DAY), last, ...hints,
    ...(leap <= last ? [leap] : [])])].sort((a, b) => a - b);
}

/** Exit 0 for true and 3 for false, so a crash is never mistaken for an answer. */
const JUDGE = `const v = new Function('return (' + process.argv[1] + '\\n)')(); process.exitCode = v ? 0 : 3`;

export async function tryLine(code: string, clock: MachineClock, dir: string, emit: (e: RoundEvent) => void): Promise<LineResult> {
  mkdirSync(dir, { recursive: true }); chmodSync(dir, 0o755);
  let problem = '', slack = 200;
  const ask = async (at: number): Promise<Outcome> => {
    emit({ type: 'clock', at, why: '' });
    const t0 = process.hrtime.bigint();
    const r = await clock.during(at, () => cell('offline', dir, '/tmp', 2, ['node', '--permission', '--max-old-space-size=96', '-e', JUDGE, '--', code]));
    const ms = Number((process.hrtime.bigint() - t0) / 1_000_000n); slack = Math.max(slack, ms);
    if (r.code !== 0 && r.code !== 3) { problem = r.code === 124 ? 'It took longer than two seconds.' : /SyntaxError/.test(r.output) ? 'It isn’t valid JavaScript.' : /ERR_ACCESS_DENIED|has been restricted/.test(r.output) ? 'It asked for something it isn’t allowed to touch.' : (/^\w*(?:Error|Exception)\b.*$/m.exec(r.output)?.[0] ?? 'It did not run.'); throw new Problem(); }
    emit({ type: 'run', at, ms, passed: r.code === 0 ? 1 : 0, failed: r.code === 0 ? 0 : 1, failing: [] });
    return r.code === 0 ? 'pass' : 'fail';
  };
  try {
    let lo = clock.trueNow();
    if (await ask(lo) === 'fail') return { verdict: 'false-today' };
    const stops = lineStops(code, lo);
    for (const at of stops) {
      if (await ask(at) === 'pass') { lo = at; continue; }
      const moment = await pin(lo, at, ask, { slackMs: slack, hints: datesIn(code) });
      const later = [await ask(moment.before + DAY), await ask(moment.before + 3 * DAY), await ask(moment.before + 40 * DAY)];
      return { verdict: 'breaks', moment, shape: later.includes('pass') ? 'some-days' : 'for-good' };
    }
    return { verdict: 'holds', until: stops.at(-1)! };
  } catch (e) {
    if (e instanceof Problem) return { verdict: 'error', message: problem };
    throw e;
  }
}

class Problem extends Error {}
