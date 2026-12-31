/**
 * Lines to try, all true at `now`. The first version had the year written in by hand.
 * The agent found that before midnight did: see lab/evidence/our-own-page.json.
 */
export function examples(now) {
  const d = new Date(now), year = d.getUTCFullYear(), soon = new Date(Date.UTC(year, d.getUTCMonth() + 3, 1));
  return [
    `new Date().getFullYear() === ${year}`,
    `new Date() < new Date('${soon.toISOString().slice(0, 10)}')`,
    `new Date().getDay() !== ${(d.getUTCDay() + 2) % 7}`,
    'Date.now() < 2 ** 31 * 1000',
  ];
}
