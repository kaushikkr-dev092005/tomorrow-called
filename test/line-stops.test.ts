import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineStops } from '../src/ahead/line.ts';
import { pin } from '../src/ahead/moment.ts';

const now = Date.UTC(2027, 0, 1, 12), end = Date.UTC(2038, 1, 1);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

test('a one-day leap failure is bracketed even when every old stop passes', async () => {
  const code = "new Date().toISOString().slice(0,10) !== '2028-02-29'";
  const stops = lineStops(code, now);
  const idx = stops.findIndex((t) => day(t) === '2028-02-29');
  assert.ok(idx > 0);
  const first = Date.UTC(2028, 1, 29);
  const got = await pin(stops[idx - 1]!, stops[idx]!,
    async (t) => day(t) === '2028-02-29' ? 'fail' : 'pass', { slackMs: 200 });
  assert.ok(got.after < first && first <= got.before && got.before - got.after <= 5000);
});
test('includes leap day even when the source contains no literal dates', () => {
  const stops = lineStops('new Date().getUTCDate() !== 29', now);
  assert.ok(stops.includes(Date.UTC(2028, 1, 29, 12)));
});
test('checks a non-leap literal and the following midnight', () => {
  const stops = lineStops("new Date().toISOString().slice(0,10) !== '2027-05-22'", now);
  assert.ok(stops.includes(Date.UTC(2027, 4, 22)));
  assert.ok(stops.includes(Date.UTC(2027, 4, 23)));
});
test('stops are unique, in order, bounded, and never in the past', () => {
  const src = ['2020-01-01', '2080-03-02', ...Array.from({length: 18}, (_, i) => '2030-01-' + (i + 10))].join(' ');
  const stops = lineStops(src, now);
  assert.ok(stops.length <= 21);
  assert.equal(stops.at(-1), end);
  assert.ok(stops.every((t,i) => t > (stops[i-1] ?? now)));
  assert.ok(stops.includes(Date.UTC(2028, 1, 29, 12)));
});
