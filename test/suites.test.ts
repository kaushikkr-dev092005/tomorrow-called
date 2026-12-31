import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, parseGo, parseJest } from '../src/ahead/suites.ts';

test('a failing teardown outweighs a passing test', () => {
  const r = merge([{ id: 'a', outcome: 'pass' }, { id: 'a', outcome: 'fail', message: 'teardown' }]);
  assert.deepEqual(r, [{ id: 'a', outcome: 'fail', message: 'teardown' }]);
});

test('go: subtests roll up into the test that can be selected', () => {
  const lines = [
    { Action: 'output', Package: 'm/p', Test: 'TestA/x', Output: 'expired\n' },
    { Action: 'fail', Package: 'm/p', Test: 'TestA/x' }, { Action: 'fail', Package: 'm/p', Test: 'TestA' },
    { Action: 'pass', Package: 'm/p', Test: 'TestB' }, { Action: 'fail', Package: 'm/p' },
  ].map((l) => JSON.stringify(l)).join('\n');
  const r = parseGo(lines, 'm');
  assert.deepEqual(r.map((t) => [t.id, t.outcome]), [['m/p.TestA', 'fail'], ['m/p.TestB', 'pass']]);
  assert.match(r[0]!.message!, /expired/);
  assert.equal(r[0]!.file, 'p/', 'the folder, so its files can be read');
  assert.equal(parseGo(JSON.stringify({ Action: 'pass', Package: 'm', Test: 'T' }), 'm')[0]!.file, './');
});

test('jest and vitest: a file that fails to load is a failure', () => {
  const r = parseJest(JSON.stringify({ testResults: [
    { name: '/r/a.test.js', status: 'failed', message: 'boom', assertionResults: [] },
    { name: '/r/b.test.js', status: 'passed', assertionResults: [{ fullName: 'b works', status: 'passed' }, { fullName: 'b later', status: 'pending' }] },
  ] }), '/r');
  assert.deepEqual(r.map((t) => t.outcome), ['fail', 'pass', 'skip']);
});
