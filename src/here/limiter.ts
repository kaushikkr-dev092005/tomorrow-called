/** There is one traveller. Visitors queue briefly, and nobody gets to hold it. */
export class Limiter {
  #o: { perCaller: number; everyMs: number; perDay: number; waiting: number };
  #recent = new Map<string, number[]>();
  #inside = 0;
  #today = { day: 0, count: 0 };

  constructor(o: { perCaller: number; everyMs: number; perDay: number; waiting: number }) { this.#o = o; }

  /** Returns a pass, or the reason there isn't one. */
  enter(who: string, now = Date.now()): { leave: () => void } | string {
    const day = Math.floor(now / 86_400_000);
    if (this.#today.day !== day) { this.#today = { day, count: 0 }; this.#recent.clear(); }
    const mine = (this.#recent.get(who) ?? []).filter((t) => now - t < this.#o.everyMs);
    if (mine.length >= this.#o.perCaller) return 'That was a lot of trips. Give it a minute.';
    if (this.#today.count >= this.#o.perDay) return 'It has travelled enough for one day. Try again tomorrow.';
    if (this.#inside >= this.#o.waiting) return 'Other people are using it. Try again in a few seconds.';
    this.#recent.set(who, [...mine, now]); this.#today.count++; this.#inside++;
    let left = false;
    return { leave: () => { if (!left) { left = true; this.#inside--; } } };
  }
}
