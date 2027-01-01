import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pin, roundest, datesIn } from '../src/ahead/moment.ts';

const at = (s: string) => Date.parse(s);
const DAY = 86_400_000;
const breaksFrom = (moment: number) => {
  const seen: number[] = [];
  return { seen, probe: async (t: number) => { seen.push(t); return t >= moment ? 'fail' as const : 'pass' as const; } };
};

test('finds midnight on New Year in two runs', async () => {
  const ny = at('2027-01-01T00:00:00Z');
  const { seen, probe } = breaksFrom(ny);
  const m = await pin(at('2026-12-31T12:00:00Z'), at('2027-01-07T12:00:00Z'), probe, { slackMs: 2000 });
  assert.equal(m.landmark, ny);
  assert.equal(seen.length, 2);
});

test('always brackets the true moment, wherever it falls', async () => {
  const lo = at('2026-12-31T12:00:00Z'), hi = lo + 7 * DAY;
  for (let i = 1; i < 300; i++) {
    const truth = lo + Math.floor((hi - lo) * (i / 300)) + i * 977;
    const { seen, probe } = breaksFrom(truth);
    const m = await pin(lo, hi, probe, { slackMs: 1500 });
    assert.ok(m.after < truth && truth <= m.before, `missed ${new Date(truth).toISOString()}`);
    assert.ok(m.before - m.after <= 5_000, `bracket too wide: ${m.before - m.after}`);
    assert.ok(seen.length <= 40, `${seen.length} runs`);
  }
});

test('tries a date written in the code first', async () => {
  const truth = at('2027-01-04T09:30:00Z');
  const { seen, probe } = breaksFrom(truth);
  const m = await pin(at('2026-12-31T12:00:00Z'), at('2027-01-07T12:00:00Z'), probe, { slackMs: 1000, hints: [truth] });
  assert.equal(m.before, truth);
  assert.equal(seen.length, 2);
});

test('finds the end of 32-bit time from ten years out', async () => {
  const truth = 2 ** 31 * 1000;
  const m = await pin(at('2027-01-01T00:00:00Z'), at('2040-01-01T00:00:00Z'), breaksFrom(truth).probe, { slackMs: 1000 });
  assert.equal(m.landmark, truth);
});

test('uses midnight in the local zone when given one', () => {
  const r = roundest(at('2026-12-31T12:00:00Z'), at('2027-01-02T12:00:00Z'), 330);
  assert.equal(new Date(r!).toISOString(), '2026-12-31T18:30:00.000Z');
});

test('reads dates in the forms people write them', () => {
  const found = datesIn(`a='2027-01-03'; b=datetime(2027, 1, 5); c=new Date(2027, 0, 5); exp: 1799000000; ms=1799000000000`);
  for (const d of ['2027-01-03', '2027-01-05']) assert.ok(found.includes(at(d)), d);
  assert.ok(found.includes(1799000000000));
});

test('always knows the way to the next leap day', async () => {
  const { toLeapDay } = await import('../src/ahead/round.ts'), on = (day: string) => new Date(Date.parse(day) + toLeapDay(Date.parse(day)) * 86_400_000).toISOString().slice(0, 10);
  assert.equal(toLeapDay(Date.parse('2026-12-31T01:00:00Z')), 425); assert.equal(toLeapDay(Date.parse('2027-01-01T01:00:00Z')), 424);
  for (const day of ['2026-12-31T23:59:00Z', '2027-01-01T00:00:00Z', '2027-07-04T12:00:00Z', '2028-02-28T23:00:00Z']) assert.equal(on(day), '2028-02-29', day);
  assert.equal(on('2028-02-29T10:00:00Z'), '2032-02-29'); assert.equal(on('2097-01-01T00:00:00Z'), '2104-02-29');
});
