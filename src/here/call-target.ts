/** Only the caller's public watch list can supply a repository. The directory
 * names it explicitly. On the keypad we can usually infer it from the date. */
type Entry = { repo: string; breaksAt: number };
const DAY = 86_400_000;
export function callTarget<T>(open: ReadonlyMap<string, T>, messages: readonly Entry[], day: number, requested?: string) {
  const same = (n: number) => Math.floor(n / DAY) === Math.floor(day / DAY);
  const today = messages.filter((m) => open.has(m.repo) && same(m.breaksAt))
    .sort((a, b) => a.breaksAt - b.breaksAt);
  const key = requested ?? today[0]?.repo ?? open.keys().next().value;
  const watched = key === undefined ? undefined : open.get(key);
  if (!watched) throw new Error('That project is no longer on the public line.');
  const hit = today.find((m) => m.repo === key);
  // Do not carry a late-night call across the date the visitor asked for.
  const at = hit ? Math.min(hit.breaksAt + 60_000, (Math.floor(day / DAY) + 1) * DAY - 1) : day;
  return { watched, at, hit };
}
