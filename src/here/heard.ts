/** Finds the date in something a person said, such as "next Friday" or "the twentieth of April". */
const DAY = 86_400_000;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50 };

/** "twenty twenty seven" -> "2027", "twenty first" -> "21", "three" -> "3" */
function digits(said: string): string {
  const words = said.toLowerCase().replace(/(\d+)(?:st|nd|rd|th)\b/g, '$1').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean), out: string[] = [];
  const value = (w?: string) => (w === undefined ? -1 : SMALL.indexOf(w) >= 0 ? SMALL.indexOf(w) : ORDINAL[w] ?? -1);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w === 'two' && words[i + 1] === 'thousand') {
      let n = 2000, j = i + 2; if (words[j] === 'and') j++;
      if (TENS[words[j]!]) { n += TENS[words[j]!]!; j++; }
      const unit = value(words[j]); if (unit > 0) { n += unit; j++; }
      out.push(String(n)); i = j - 1; continue;
    }
    if (TENS[w]) {
      const next = words[i + 1];
      if (w === 'twenty' && next && (TENS[next] || value(next) >= 10)) { // a year: twenty twenty-seven
        let n = 2000 + (TENS[next] ?? value(next)), j = i + 2; const unit = value(words[j]);
        if (TENS[next] && unit > 0 && unit < 10) { n += unit; j++; }
        out.push(String(n)); i = j - 1; continue;
      }
      const unit = value(next); if (unit > 0 && unit < 10) { out.push(String(TENS[w]! + unit)); i++; } else out.push(String(TENS[w]));
      continue;
    }
    const v = value(w); out.push(v >= 0 && w !== 'second' || w === 'second' && /^(of|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(words[i + 1] ?? '') ? String(v) : w);
  }
  return out.join(' ');
}

export function dateIn(said: string, now: number): number | undefined {
  const s = digits(said), today = new Date(now), noon = (y: number, m: number, d: number) => Date.UTC(y, m, d, 12), Y = today.getUTCFullYear();
  // Prefer a day beside the month over incidental counts, such as
  // "two tests ... April 18". Do not roll an invalid date into another month.
  const named = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/.exec(s);
  if (named) {
    const index = MONTHS.indexOf(named[0]), explicit = /\b(20\d\d)\b/.exec(s);
    const left = s.slice(0, named.index).trim(), right = s.slice(named.index + named[0].length).trim();
    const number = /^(?:the )?(\d{1,2}|second)\b/.exec(right)?.[1] ?? /\b(\d{1,2})(?: of)?$/.exec(left)?.[1];
    const day = number === 'second' ? 2 : Number(number ?? 1);
    const start = explicit ? Number(explicit[1]) : Y;
    for (let y = start; y <= start + (explicit ? 0 : 8); y++) {
      const at = noon(y, index, day);
      if (new Date(at).getUTCMonth() !== index) continue;
      if (explicit || Math.floor(at / DAY) >= Math.floor(now / DAY)) return at;
    }
    return undefined;
  }
  if (/\btomorrow\b/.test(s)) return now + DAY;
  if (/\b(?:today|now)\b/.test(s)) return now;

  const span = /\b(?:in |after )?(\d+|an?) (day|week|month|year)s?\b/.exec(s) ?? /\b(next) (week|month|year)\b/.exec(s);
  if (span) {
    const n = /^\d/.test(span[1]!) ? +span[1]! : 1, unit = span[2]!;
    if (unit === 'day' || unit === 'week') return now + n * (unit === 'day' ? 1 : 7) * DAY;
    const d = new Date(now); if (unit === 'month') d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
    return +d;
  }
  const year = /\b(20\d\d)\b/.exec(s), rest = year ? s.replace(year[0], ' ') : s;
  const pick = (m: number, d: number) => { const y = year ? +year[1]! : noon(Y, m, d) >= now - DAY ? Y : Y + 1; return noon(y, m, d); };
  if (/\bchristmas\b/.test(s)) return pick(11, 25);
  if (/\bnew year/.test(s)) return pick(0, 1);
  const w = WEEKDAYS.findIndex((x) => s.includes(x));
  if (w >= 0) return now + (((w - today.getUTCDay() + 6) % 7) + 1) * DAY;
  return year ? noon(+year[1]!, 0, 1) : undefined;
}
