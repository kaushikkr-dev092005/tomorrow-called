import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examples } from '../src/web/examples.js';

/** The page invites people to try a line that is true today. The agent runs this on other days too. */
test('every example line on the page is true today', () => {
  for (const line of examples(Date.now())) assert.equal(new Function(`return (${line})`)(), true, line);
});

/** The telephone book printed 01 04 2027 for everybody, and an American telephone reads that as 4 January. */
test('the telephone book gives the figures in the order the telephone reads them', async () => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }) });
  const { figures } = await import('../src/web/phone.js'), day = Date.UTC(2027, 3, 1, 23, 59);
  assert.equal(figures(day, ['month', 'day', 'year']), '04 01 2027');
  assert.equal(figures(day, ['day', 'month', 'year']), '01 04 2027');
});
