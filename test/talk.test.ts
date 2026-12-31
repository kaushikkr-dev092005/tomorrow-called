import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bakery, calling, hello, ordinal, tests } from '../src/here/talk.ts';
import type { ShopWindow } from '../src/types.ts';

const at = (s: string) => Date.parse(s), now = at('2026-12-31T09:00:00Z');
const open = (o: object = {}): ShopWindow => ({ now: '', loaves: [{ name: 'Rye', shape: 'tin', cents: 800 }], saleDaysLeft: 3, soldLastYear: 1, cards: { ok: true }, orders: { ok: true }, ...o }) as ShopWindow;

test('says dates the way people do', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30, 31].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '31st']);
  assert.equal(hello(at('2027-04-18T12:00:00Z'), now), "Hello? It's Sunday the 18th of April 2027 here.");
  assert.match(hello(at('2028-02-29T12:00:00Z'), now), /leap day/);
  assert.match(hello(at('2027-01-01T12:00:00Z'), now), /^Happy New Year/);
});

test('reports the tests that really ran', () => {
  assert.equal(tests({ project: 'tough-cookie', passed: 1059, failed: 0 }, now), 'All 1,059 tests in tough-cookie pass.');
  assert.equal(tests({ project: 'tough-cookie', passed: 1057, failed: 2, since: at('2027-04-18T21:06:29Z') }, at('2027-05-01T12:00:00Z')), '2 tests in tough-cookie have stopped passing. They were fine until the 18th of April.');
  assert.match(tests({ project: 'tough-cookie', passed: 1057, failed: 2, since: at('2027-04-18T21:06:29Z') }, at('2027-04-18T21:07:29Z')), /It happened a minute ago\.$/);
});

test('tells the worst about the bakery, and stops at two', () => {
  assert.deepEqual(bakery(open(), now), ["The bakery's open, and everything works."]);
  const bad = bakery(open({ loaves: [{ name: 'Rye', shape: 'tin', cents: 0 }], saleDaysLeft: -160, cards: { ok: false, error: 'x509' } }), at('2027-06-20T12:00:00Z'));
  assert.equal(bad.length, 2); assert.match(bad[0]!, /free/); assert.match(bad[1]!, /card machine/);
  assert.match(bakery({ now: '', error: 'pq: date field value out of range' }, at('2028-02-29T12:00:00Z'))[0]!, /there wasn't one/);
});

test('calls with news, and does not promise free bread that has already begun', () => {
  const lines = calling({ from: at('2027-01-07T09:00:00Z'), now, worst: { project: 'tough-cookie', count: 2, at: at('2027-04-18T21:06:29Z') }, free: at('2027-04-01T00:00:00Z') });
  assert.equal(lines[0], "Hi, it's me. I'm calling from next week. It's Thursday the 7th of January here.");
  assert.match(lines[1]!, /two in tough-cookie are going to break, on the 18th of April/);
  assert.equal(calling({ from: now, now: at('2027-05-01T00:00:00Z'), free: at('2027-04-01T00:00:00Z') }).length, 3);
});
