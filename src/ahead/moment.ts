/**
 * Finds the moment a test starts failing.
 *
 * Plain bisection from one week needs about 20 runs. Most time bugs start at a
 * round moment (midnight, the 1st, New Year, 2^31), so this tries round moments
 * and dates written in the code first, and falls back to halving in between.
 */
import { dateLiterals } from './culprit.ts';
import type { Moment, Outcome } from '../types.ts';

export type Probe = (at: number) => Promise<Outcome>;

export interface PinOptions {
  /** How long one run takes. A bracket can never be tighter than this. */
  slackMs: number;
  /** Dates found in the failing code, tried first. */
  hints?: number[];
  /** Offset from UTC of the zone the tests run in, in minutes. */
  zoneOffsetMin?: number;
  maxProbes?: number;
}

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const EPOCH_LIMITS = [2 ** 31 * 1000];

/** The roundest instant strictly inside (lo, hi): year, month, day, hour, then minute. */
export function roundest(lo: number, hi: number, offsetMin = 0): number | undefined {
  const mid = (lo + hi) / 2;
  const inside = (t: number) => t > lo && t < hi;
  const nearest = (ts: number[]) =>
    ts.filter(inside).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];

  const limit = nearest(EPOCH_LIMITS);
  if (limit !== undefined) return limit;

  const shift = offsetMin * MIN;
  const from = new Date(lo + shift), to = new Date(hi + shift);
  const years: number[] = [];
  for (let y = from.getUTCFullYear(); y <= to.getUTCFullYear() + 1; y++) years.push(Date.UTC(y, 0, 1) - shift);
  const year = nearest(years);
  if (year !== undefined) return year;

  const months: number[] = [];
  for (let m = 0; m <= 13; m++) months.push(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + m, 1) - shift);
  const month = nearest(months);
  if (month !== undefined) return month;

  for (const unit of [DAY, HOUR, MIN]) {
    const base = Math.round((mid + shift) / unit) * unit - shift;
    const hit = nearest([base - unit, base, base + unit]);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** Requires: passes at `lo`, fails at `hi`. Keeps that true at every step. */
export async function pin(lo: number, hi: number, probe: Probe, opts: PinOptions): Promise<Moment> {
  const slack = Math.max(opts.slackMs, 1000) + 1000;
  const resolution = Math.max(5000, slack * 2);
  const hints = [...(opts.hints ?? [])];
  let left = opts.maxProbes ?? 40;
  let halve = false;

  // A skipped or absent test cannot confirm either side of a transition.
  const check = async (at: number) => { left--; return probe(at); };

  while (hi - lo > resolution && left > 0) {
    const hint = takeInside(hints, lo, hi);
    const target = hint ?? (halve ? undefined : roundest(lo, hi, opts.zoneOffsetMin));
    halve = hint === undefined && !halve;

    if (target === undefined) {
      const mid = Math.floor((lo + hi) / 2);
      const result = await check(mid);
      if (result === 'skip') return { after: lo, before: hi };
      if (result === 'pass') lo = mid; else hi = mid;
      continue;
    }
    const result = await check(target);
    if (result === 'skip') return { after: lo, before: hi };
    if (result === 'pass') { lo = target; continue; }
    hi = target;
    // It fails at the landmark. If it passes just before, the landmark is the answer.
    const justBefore = target - slack;
    if (justBefore <= lo) break;
    if (left <= 0) return { after: lo, before: hi };
    const earlier = await check(justBefore);
    if (earlier === 'skip') return { after: lo, before: hi };
    if (earlier === 'pass') return { after: justBefore, before: target, landmark: target };
    hi = justBefore;
  }
  const landmark = roundest(lo, hi + 1, opts.zoneOffsetMin);
  return { after: lo, before: hi, ...(landmark !== undefined && landmark % HOUR === 0 ? { landmark } : {}) };
}

function takeInside(hints: number[], lo: number, hi: number): number | undefined {
  while (hints.length) {
    const h = hints.shift()!;
    if (h > lo && h < hi) return h;
  }
  return undefined;
}

/** Instants worth trying first, read from dates in the failing code. */
export function datesIn(text: string): number[] {
  return [...new Set(dateLiterals(text).flatMap((d) => (d.wholeDay ? [d.at, d.at + DAY] : [d.at])))];
}
