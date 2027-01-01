import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pin } from '../src/ahead/moment.ts';

const day = 86_400_000;
const first = Date.UTC(2030, 0, 1);
const start = first - day;
const end = first + day;

test('a skipped check just before midnight cannot become the last pass', async () => {
  const m = await pin(start, end,
    async t => t >= first ? 'fail' : t >= first - 60_000 ? 'skip' : 'pass', { slackMs: 300 });
  assert.deepEqual(m, { after: start, before: first });
});

test('a missing test at a suggested date preserves both known endpoints', async () => {
  const m = await pin(start, end, async () => 'skip', { slackMs: 300, hints: [first - 123] });
  assert.deepEqual(m, { after: start, before: end });
});

test('a skipped bisection step after a real pass preserves the narrower interval', async () => {
  const times: number[] = [];
  const m = await pin(start, end, async at => {
    times.push(at);
    return at === first ? 'pass' : 'skip';
  }, { slackMs: 300 });
  assert.deepEqual(times, [first, first + day / 2]);
  assert.deepEqual(m, { after: first, before: end });
});

test('do not spend an extra probe or imply a confirmed landmark when the budget ends', async () => {
  let calls = 0;
  const m = await pin(start, end, async () => { calls++; return 'fail'; }, { slackMs: 300, maxProbes: 1 });
  assert.equal(calls, 1);
  assert.deepEqual(m, { after: start, before: first });
});
