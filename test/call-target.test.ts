import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callTarget } from '../src/here/call-target.ts';

const open = new Map([['s/cookie', 'cookie'], ['t/go', 'go-tuf'], ['n/core', 'notation'], ['u/shop', 'bakery']]);
const when = (s: string) => Date.parse(s);
const rows = [
  { repo: 's/cookie', breaksAt: when('2027-04-18T21:06:29Z') },
  { repo: 't/go', breaksAt: when('2030-01-01T00:00:00Z') },
  { repo: 'n/core', breaksAt: when('2029-03-18T10:00:00Z') },
  { repo: 'u/shop', breaksAt: when('2027-01-11T00:00:00Z') },
  { repo: 'u/shop', breaksAt: when('2027-06-14T09:00:00Z') },
];
const noon = (day: string) => when(day + 'T12:00:00Z');

test('routes an explicit directory entry and a dialled date to the matching project', () => {
  assert.equal(callTarget(open, rows, noon('2030-01-01'), 't/go').watched, 'go-tuf');
  assert.equal(callTarget(open, rows, noon('2030-01-01')).watched, 'go-tuf');
  assert.equal(callTarget(open, rows, noon('2029-03-18')).watched, 'notation');
  assert.equal(callTarget(open, rows, noon('2027-04-18')).at, when('2027-04-18T21:07:29Z'));
});
test('chooses the correct failure on a project with multiple dates', () => {
  assert.equal(callTarget(open, rows, noon('2027-06-14'), 'u/shop').at, when('2027-06-14T09:01:00Z'));
});
test('honours a chosen project even on a shared date and never silently substitutes a hidden one', () => {
  const extra = [...rows, { repo: 's/cookie', breaksAt: noon('2030-01-01') }, { repo: 'private', breaksAt: noon('2027-01-10') }];
  assert.equal(callTarget(open, extra, noon('2030-01-01'), 's/cookie').watched, 'cookie');
  assert.equal(callTarget(open, extra, noon('2027-01-10')).hit, undefined);
  assert.throws(() => callTarget(open, extra, noon('2027-01-10'), 'private'));
  assert.throws(() => callTarget(new Map(), rows, noon('2027-01-15')));
});
test('does not cross midnight or give a failure time to an unrelated day', () => {
  const late = when('2027-04-20T23:59:45Z');
  const target = callTarget(open, [{repo: 's/cookie', breaksAt: late}], noon('2027-04-20'));
  assert.ok(target.at >= late && target.at < when('2027-04-21T00:00:00Z'));
  assert.equal(callTarget(open, rows, noon('2027-06-01')).hit, undefined);
});
