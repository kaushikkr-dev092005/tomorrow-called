/**
 * What the agent says on the telephone.
 *
 * Every fact in it was just seen on the day being called: the tests that ran
 * there, and the bakery as it stood. Each sentence is spoken on its own, so the
 * first can be heard while the rest are still being made.
 */
import type { ShopWindow } from '../types.ts';

const DAY = 86_400_000;

/** The operator's lines never change, so they are recorded once and kept with the page. */
export const OPERATOR = {
  hello: 'Operator. What date, please?',
  through: 'Thank you. Putting you through.',
  past: "I'm sorry. That date is no longer in service. Please try a later one.",
  never: "I'm sorry. There is no such date. Please check your calendar and dial again.",
  unassigned: "I'm sorry. That date has not been connected yet.",
  today: "That's today. You're already there.",
  unheard: "I'm sorry, I didn't catch a date. Try: the twentieth of April.",
  engaged: "I'm sorry. All of our lines are busy. Please try again in a minute.",
} as const;

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const part = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
export const spokenDay = (t: number, year = true) => `${part(t, { weekday: 'long' })} the ${ordinal(new Date(t).getUTCDate())} of ${part(t, { month: 'long' })}${year ? ` ${new Date(t).getUTCFullYear()}` : ''}`;
const monthDay = (t: number) => `the ${ordinal(new Date(t).getUTCDate())} of ${part(t, { month: 'long' })}`;
const same = (a: number, b: number) => Math.floor(a / DAY) === Math.floor(b / DAY);

export function hello(at: number, now: number): string {
  const d = new Date(at), key = `${d.getUTCMonth() + 1}-${d.getUTCDate()}`, day = spokenDay(at);
  if (same(at, now + 7 * DAY)) return `Hello again. It's ${day} here.`;
  if (key === '1-1') return `Happy New Year! It's ${day} here.`;
  if (key === '12-25') return `Merry Christmas! It's ${day} here.`;
  if (key === '2-29') return `Hello? It's ${day} here. A leap day!`;
  return `Hello? It's ${day} here.`;
}

export interface Tests { project: string; passed: number; failed: number; /** When these are known to start failing. */ since?: number }
const MINUTE = 60_000;

export function tests(t: Tests, at: number): string {
  if (!t.failed) return `All ${t.passed.toLocaleString('en')} tests in ${t.project} pass.`;
  const many = t.failed === 1 ? 'One test' : `${t.failed} tests`;
  const until = t.since === undefined ? '' : at - t.since < 2 * MINUTE ? ' It happened a minute ago.' : same(t.since, at) ? ' It happened today.' : ` ${t.failed === 1 ? 'It was' : 'They were'} fine until ${monthDay(t.since)}.`;
  return `${many} in ${t.project} ${t.failed === 1 ? 'has' : 'have'} stopped passing.${until}`;
}

/** The worst thing first, and never more than two, because this is a telephone call. */
export function bakery(view: ShopWindow, at: number): string[] {
  if (view.error !== undefined) {
    const d = new Date(at), leap = d.getUTCMonth() === 1 && d.getUTCDate() === 29;
    return [leap ? "And the bakery hasn't opened. It went to look up this day last year, and there wasn't one." : "And the bakery hasn't opened. Something is wrong with its computer."];
  }
  const free = view.loaves.every((l) => l.cents === 0), sale = view.saleDaysLeft ?? 0, trouble: [string, string][] = [];
  if (!view.orders.ok) trouble.push(["The bakery can't write down orders any more. The time doesn't fit in the book.", '']);
  if (free) trouble.push(['Everything in the bakery is free. The price list ran out, and nobody noticed.', 'And everything is still free.']);
  if (!view.cards.ok) trouble.push(["The bakery's card machine has stopped. Its certificate ran out.", "And the card machine doesn't work."]);
  if (sale < 0) trouble.push([`The sign in the bakery says the sale ends in minus ${-sale} ${sale === -1 ? 'day' : 'days'}.`, `And the sign says the sale ends in minus ${-sale} days.`]);
  if (!trouble.length) return ["The bakery's open, and everything works."];
  return trouble.slice(0, 2).map(([first, then], i) => (i ? then : first));
}

/** What it says when it is the one calling. */
export function calling(o: { from: number; now: number; worst?: { project: string; count: number; at: number }; free?: number }): string[] {
  const lines = [`Hi, it's me. I'm calling from next week. It's ${spokenDay(o.from, false)} here.`];
  if (o.worst) lines.push(`I ran the tests on this side, and ${o.worst.count === 1 ? 'one' : o.worst.count === 2 ? 'two' : o.worst.count} in ${o.worst.project} ${o.worst.count === 1 ? 'is' : 'are'} going to break, on ${monthDay(o.worst.at)}.`);
  else lines.push('I ran the tests on this side, and everything passes.');
  if (o.free !== undefined && o.free > o.now) lines.push(`Oh, and from ${monthDay(o.free)}, everything in the bakery is free.`);
  lines.push("I've left you a note. If you want to try another day, just dial it.");
  return lines;
}
