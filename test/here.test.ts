import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Limiter } from '../src/here/limiter.ts';
import { group, speak, when, write } from '../src/here/words.ts';
import type { Finding } from '../src/types.ts';

const at = (s: string) => Date.parse(s), now = at('2026-12-31T09:00:00Z');
const finding = (id: string, after: string, before: string, extra: Partial<Finding> = {}): Finding => ({ test: { id, outcome: 'fail' }, moment: { after: at(after), before: at(before) }, shape: 'for-good', probes: [], ...extra });
const cookie = { file: 'lib/data/parser.ts', line: 812, text: '18-Apr-2027 21:06:29', at: at('2027-04-18T21:06:29Z') };

test('tests that break together make one message', () => {
  const g = group([finding('b', '2027-04-18T21:06:20Z', '2027-04-18T21:06:31Z'), finding('c', '2027-05-01T00:00:00Z', '2027-05-01T00:00:03Z'), finding('a', '2027-04-18T21:06:25Z', '2027-04-18T21:06:30Z')]);
  assert.deepEqual(g.map((x) => x.map((f) => f.test.id)), [['a', 'b'], ['c']]);
});

test('uses the date in the code only when the runs agree with it', () => {
  assert.equal(when(finding('a', '2027-04-18T21:06:20Z', '2027-04-18T21:06:31Z', { culprit: cookie })), cookie.at);
  assert.equal(when(finding('a', '2027-05-01T00:00:00Z', '2027-05-01T00:00:03Z', { culprit: cookie })), at('2027-05-01T00:00:03Z'));
});

test('writes a message with the date, the line and the time left', () => {
  const f = finding('a', '2027-04-18T21:06:20Z', '2027-04-18T21:06:31Z', { culprit: cookie });
  assert.equal(write('salesforce/tough-cookie', [f, f], now), '2 tests in tough-cookie stop passing on 18 April 2027 at 21:06 UTC. It looks like the date in parser.ts, line 812. You have 108 days.');
  const said = speak('salesforce/tough-cookie', [f], now, at('2027-01-07T09:00:00Z'));
  assert.match(said, /^Hi\. It's me, calling from next week\. It's Thursday,? 7 January here\. A test in tough cookie stops/);
  assert.doesNotMatch(said, /parser\.ts/);
});

test('one visitor cannot hold the traveller', () => {
  const l = new Limiter({ perCaller: 2, everyMs: 1000, perDay: 10, waiting: 3 });
  const a = l.enter('a', now), b = l.enter('a', now);
  assert.ok(typeof a === 'object' && typeof b === 'object');
  assert.equal(typeof l.enter('a', now), 'string');
  assert.equal(typeof l.enter('b', now), 'object');
  assert.equal(typeof l.enter('c', now), 'string', 'the queue is full');
  a.leave(); a.leave();
  assert.equal(typeof l.enter('c', now), 'object');
  assert.equal(typeof l.enter('d', now), 'string', 'leaving twice frees one place, not two');
});
