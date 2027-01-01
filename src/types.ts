/** Shared between the two computers: `here` (true clock) and `ahead` (moved clock). */

export type Outcome = 'pass' | 'fail' | 'skip';

export interface TestResult {
  /** Stable name the suite can be asked to run again, e.g. `tests/test_a.py::test_b`. */
  id: string;
  file?: string;
  outcome: Outcome;
  message?: string;
}

/** A moment in time bracketed by two real runs: it passed at `after` and failed at `before`. */
export interface Moment {
  after: number;
  before: number;
  /** A calendar landmark inside the bracket (midnight, New Year, 2^31), when there is one. */
  landmark?: number;
}

/** A date in the source that agrees with the moment. A likely cause, not a proven one. */
export interface Culprit { file: string; line: number; text: string; at: number }

export interface Finding {
  test: TestResult;
  moment: Moment;
  culprit?: Culprit;
  /** `for-good`: every later day we tried failed. `some-days`: at least one later day passed. */
  shape: 'for-good' | 'some-days';
  probes: { at: number; outcome: Outcome }[];
}

export interface RoundReport {
  repo: string;
  /** Set when only part of the repository is watched. */
  folder?: string;
  sha: string;
  suite: string;
  trueNow: number;
  aheadAt: number;
  home: { passed: number; failed: number; skipped: number };
  ahead: { passed: number; failed: number; skipped: number };
  findings: Finding[];
  /** Failed ahead, but did not repeat cleanly. Never reported as a finding. */
  unstable: string[];
  runs: number;
  ms: number;
}

/** Streamed as NDJSON while a round happens, so a person can watch the clock move. */
export type RoundEvent =
  | { type: 'step'; text: string }
  | { type: 'clock'; at: number; why: string }
  | { type: 'run'; at: number; passed: number; failed: number; ms: number; failing: string[] }
  | { type: 'moment'; test: string; moment: Moment }
  | { type: 'report'; report: RoundReport }
  | ({ type: 'repair' } & RepairResult)
  | { type: 'day'; at: number; passed: number; failed: number }
  | ({ type: 'line' } & LineResult)
  | { type: 'heard'; text: string; at?: number }
  | { type: 'shop'; at: number; view: ShopWindow }
  | { type: 'say'; text: string; mp3?: string }
  | { type: 'error'; message: string };

export interface FileRead { path: string; content: string }

export interface RepairRequest {
  /** Pin the candidate to the checkout that produced the findings. */
  sha?: string;
  slug: string;
  folder?: string;
  edits: { path: string; content: string }[];
  /** Tests the change is meant to fix. */
  tests: string[];
  /** Times to try the change at, besides today. */
  at: number[];
}

export interface CheckCounts { passed: number; failed: number; skipped: number }
export interface RepairCheck {
  at: number; passed: number; failed: number;
  skipped?: number;
  baseline?: CheckCounts;
  regressions?: number;
}

export interface RepairResult {
  ok: boolean;
  checks: RepairCheck[];
  broken: TestResult[];
}

/** What happened to one line of code as time went on. */
export type LineResult =
  | { verdict: 'breaks'; moment: Moment; shape: 'for-good' | 'some-days' }
  | { verdict: 'holds'; until: number }
  | { verdict: 'false-today' }
  | { verdict: 'error'; message: string };

export interface Check { ok: boolean; error?: string }

/** The bakery as its own server describes it, or the error it gave instead. */
export type ShopWindow =
  | { now: string; loaves: { name: string; shape: string; cents: number }[]; saleDaysLeft: number | null; soldLastYear: number; cards: Check; orders: Check; error?: undefined }
  | { now: string; error: string };
