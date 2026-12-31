/**
 * Moves the whole computer in time.
 *
 * Tools like libfaketime change what one process is told. This changes the
 * machine's clock, so static binaries, databases, cron and new files agree.
 * It needs a real kernel of its own: a container is refused.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const TOLERANCE_MS = 2000;

export class ClockMoved extends Error {}

export class MachineClock {
  #trueMs: number;
  #mono: bigint;
  #residenceMs: number;

  /** `trueNow` comes from the other computer: this one cannot be trusted to know. */
  constructor(trueNow: number, residenceDays: number) {
    this.#trueMs = trueNow;
    this.#mono = process.hrtime.bigint();
    this.#residenceMs = residenceDays * 86_400_000;
  }

  /** Real time, however far this computer has been moved. Unaffected by `date -s`. */
  trueNow(): number {
    return this.#trueMs + Number((process.hrtime.bigint() - this.#mono) / 1_000_000n);
  }

  async moveTo(at: number): Promise<void> {
    await exec('sudo', ['-n', 'date', '-s', `@${(at / 1000).toFixed(3)}`]);
    const off = Date.now() - at;
    if (Math.abs(off) > TOLERANCE_MS) throw new ClockMoved(`asked for ${new Date(at).toISOString()}, got ${new Date().toISOString()}`);
  }

  /** Runs `work` at `at` and throws if anything moved the clock meanwhile. */
  async during<T>(at: number, work: () => Promise<T>): Promise<T> {
    await this.moveTo(at);
    const started = process.hrtime.bigint();
    const result = await work();
    const expected = at + Number((process.hrtime.bigint() - started) / 1_000_000n);
    if (Math.abs(Date.now() - expected) > TOLERANCE_MS) throw new ClockMoved('the clock was changed during a run');
    return result;
  }

  goHome(): Promise<void> { return this.moveTo(this.trueNow()); }
  /** Back to where it lives. */
  settle(): Promise<void> { return this.moveTo(this.trueNow() + this.#residenceMs); }
}

/**
 * The real time, from the platform's own replies. A crash in the middle of a trip
 * would otherwise leave this computer stranded, with no idea what day it really is.
 */
export async function platformTime(): Promise<number | undefined> {
  try {
    const res = await fetch('http://sprite.internal/v1/gateway/list', { signal: AbortSignal.timeout(5000) });
    const at = Date.parse(res.headers.get('date') ?? '');
    return Number.isFinite(at) ? at : undefined;
  } catch { return undefined; }
}
