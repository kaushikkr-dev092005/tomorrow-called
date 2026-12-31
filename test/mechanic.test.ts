import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdits, BadEdit } from '../src/here/mechanic.ts';

const files = new Map([['a.test.ts', "it('works', () => {\n  const x = 1;\n});\n"]]);

test('applies exact edits in order', () => {
  const [f] = applyEdits(files, [{ path: 'a.test.ts', find: 'x = 1', replace: 'x = 2' }, { path: 'a.test.ts', find: 'x = 2', replace: 'x = 3' }]);
  assert.match(f!.content, /x = 3/);
});
test('refuses edits that are ambiguous, empty, or outside the files it was shown', () => {
  for (const e of [{ path: 'a.test.ts', find: 'nowhere', replace: '' }, { path: 'a.test.ts', find: '', replace: 'y' }, { path: '../../etc/passwd', find: 'a', replace: 'b' }]) {
    assert.throws(() => applyEdits(files, [e]), BadEdit);
  }
});
test('refuses to make a test pass by skipping it', () => {
  assert.throws(() => applyEdits(files, [{ path: 'a.test.ts', find: "it('works'", replace: "it.skip('works'" }]), /skips a test/);
});
