/**
 * Points at the date in the code that explains a moment.
 *
 * The runs prove *when* a test breaks. This is only a reading of the source that
 * happens to agree with them, so it is reported as "likely", never as proof.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Culprit, Moment } from '../types.ts';

const DAY = 86_400_000, SECOND = 1000;
const SKIP = new Set(['node_modules', '.git', '.venv', 'dist', 'build', 'vendor', 'target', 'coverage', '__pycache__']);
/** Notes such as a README are left out. They describe dates, and nothing runs them. */
const TEXT = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|java|json|ya?ml|toml|txt|ini|cfg|sql|html|xml|csv|snap|http)$/i;
const SEALED = /\.(?:pem|crt|cer|der|p7s|p7b|p12|pfx|key|sig)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export interface DateLiteral { text: string; at: number; index: number; /** Written without a time of day. */ wholeDay: boolean }

export function dateLiterals(source: string): DateLiteral[] {
  const out: DateLiteral[] = [];
  const add = (m: RegExpMatchArray, at: number, wholeDay: boolean) => {
    if (Number.isFinite(at)) out.push({ text: m[0], at, index: m.index ?? 0, wholeDay });
  };
  for (const m of source.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?/g)) {
    add(m, Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)), !m[4]);
  }
  // "Sun, 18-Apr-2027 21:06:29 GMT" and "18 Apr 2027 21:06:29"
  for (const m of source.matchAll(/\b(\d{1,2})[- ]([A-Z][a-z]{2})[a-z]*[- ](20\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?/g)) {
    const month = MONTHS.indexOf(m[2]!.toLowerCase());
    if (month >= 0) add(m, Date.UTC(+m[3]!, month, +m[1]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)), !m[4]);
  }
  // date(2027, 1, 3) in Python and Go. JavaScript counts months from 0.
  for (const m of source.matchAll(/(new Date|Date\.UTC|[Dd]ate(?:time)?)\(\s*(20\d\d)\s*,\s*(?:time\.)?(\w+)\s*,\s*(\d{1,2})\s*(?:,\s*(\d{1,2})\s*,\s*(\d{1,2})(?:\s*,\s*(\d{1,2}))?)?/g)) {
    const named = MONTHS.indexOf(m[3]!.slice(0, 3).toLowerCase());
    const month = named >= 0 ? named : m[1]!.startsWith('new') || m[1] === 'Date.UTC' ? +m[3]! : +m[3]! - 1;
    add(m, Date.UTC(+m[2]!, month, +m[4]!, +(m[5] ?? 0), +(m[6] ?? 0), +(m[7] ?? 0)), !m[5]);
  }
  for (const m of source.matchAll(/(?<![\d.])([12]\d{9})(\d{3})?(?![\d.])/g)) add(m, m[2] ? +m[0] : +m[1]! * 1000, false);
  // A JWT carries its own expiry.
  for (const m of source.matchAll(/\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]*/g)) {
    try {
      const exp = (JSON.parse(Buffer.from(m[1]!, 'base64url').toString('utf8')) as { exp?: number }).exp;
      if (typeof exp === 'number') out.push({ text: `token expiring ${new Date(exp * 1000).toISOString()}`, at: exp * 1000, index: m.index, wholeDay: false });
    } catch { /* not a token after all */ }
  }
  return out;
}

/**
 * Dates inside certificates and signatures. Both are DER, where a time is a tag,
 * a length and plain digits, so there is no need to understand the rest of the file.
 */
export function sealedDates(file: Buffer): DateLiteral[] {
  const parts = [file.toString('latin1')];
  for (const m of parts[0]!.matchAll(/-----BEGIN [^-]+-----([^-]+)-----END/g)) parts.push(Buffer.from(m[1]!, 'base64').toString('latin1'));
  return parts.flatMap((der) => [...der.matchAll(/\x17\x0d(\d{12})Z|\x18\x0f(\d{14})Z/g)].map((m) => {
    const d = m[2] ?? `${+m[1]!.slice(0, 2) < 50 ? '20' : '19'}${m[1]}`;
    const at = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10), +d.slice(10, 12), +d.slice(12, 14));
    return { text: `certificate date ${new Date(at).toISOString()}`, at, index: 0, wholeDay: false };
  }));
}

/** 0 when the date fits the moment exactly, higher when it fits loosely, undefined when it does not. */
export function fits(d: DateLiteral, m: Moment): number | undefined {
  const inside = (t: number, slack: number) => t > m.after - slack && t <= m.before + slack;
  if (inside(d.at, SECOND)) return d.wholeDay ? 1 : 0;
  // "valid until 2 January" usually means it breaks when the 3rd begins.
  if (d.wholeDay && inside(d.at + DAY, SECOND)) return 2;
  // The same date read in another time zone.
  if (d.wholeDay && Math.abs(d.at - m.before) <= 14 * 3_600_000) return 3;
  return undefined;
}

const OTHER_TEST = /(?:[._-](?:test|spec)\.[^/]+|(?:^|\/)test_[^/]+\.py)$/i;

export function findCulprit(repo: string, testFile: string | undefined, moment: Moment, message = ''): Culprit | undefined {
  const files: { file: string; source: string }[] = [];
  let best: (Culprit & { score: number }) | undefined, budget = 4000;
  const here = testFile?.split('/').slice(0, -1).join('/').replace(/^\.$/, '') ?? '';
  const visit = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (budget <= 0) return;
      const path = join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP.has(e.name)) visit(path); continue; }
      const sealed = SEALED.test(e.name);
      if (!e.isFile() || !(sealed || TEXT.test(e.name)) || statSync(path).size > 2_000_000) continue;
      budget--;
      const file = relative(repo, path).replaceAll('\\', '/');
      // A date in some other test can't be what broke this one.
      if (file !== testFile && OTHER_TEST.test(file)) continue;
      const raw = readFileSync(path), source = sealed ? '' : raw.toString('utf8');
      if (source) files.push({ file, source });
      for (const d of sealed ? sealedDates(raw) : [...dateLiterals(source), ...(source.includes('-----BEGIN') ? sealedDates(raw) : [])]) {
        const fit = fits(d, moment);
        if (fit === undefined) continue;
        const score = fit * 10 + (file === testFile ? 0 : here && file.startsWith(here) ? 1 : /test|spec|fixture/i.test(file) ? 2 : 5);
        if (!best || score < best.score) best = { file, line: source.slice(0, d.index).split('\n').length, text: d.text, at: d.at, score };
      }
    }
  };
  try { visit(repo); } catch { /* an unreadable folder only costs us the hint */ }
  if (!best) return oldYear(files, testFile, moment, message);
  const { score: _, ...culprit } = best;
  return culprit;
}

/** What breaks at New Year is often just last year's number, written down: `=== 2026`. */
function oldYear(files: { file: string; source: string }[], testFile: string | undefined, moment: Moment, message: string): Culprit | undefined {
  const day = new Date(moment.landmark ?? NaN), next = new Date(+day + 14 * 3_600_000);
  if (!moment.landmark || next.getUTCMonth() !== 0 || next.getUTCDate() > 2) return undefined;
  const year = String(next.getUTCFullYear() - 1), whole = new RegExp(`(?<!\\d)${year}(?!\\d)`);
  // The failure usually quotes the code. If that exact text is in a file, that is the place.
  const quoted = message.split('\n').filter((l) => whole.test(l)).map((l) => l.replace(/^.*?(?:Error\b[^:]*|FAIL\S*):\s*/, '').trim()).filter((q) => q.length >= 10);
  const at = (file: string, source: string, index: number): Culprit => ({ file, line: source.slice(0, index).split('\n').length, text: year, at: moment.landmark! });
  for (const q of quoted) for (const f of files) { const i = f.source.indexOf(q); if (i >= 0) return at(f.file, f.source, i); }
  const own = files.find((f) => f.file === testFile), i = own ? own.source.search(whole) : -1;
  return own && i >= 0 ? at(own.file, own.source, i) : undefined;
}
