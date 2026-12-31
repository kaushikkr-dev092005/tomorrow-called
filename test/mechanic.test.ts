import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdits, BadEdit } from '../src/here/mechanic.ts';
import { onlyJson } from '../src/here/think.ts';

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
test('leaves a skip that was already there alone', () => {
  const [f] = applyEdits(new Map([['s_test.go', 't.Skip("no database")\nx := 1\n']]), [{ path: 's_test.go', find: 'x := 1', replace: 'x := 2' }]);
  assert.match(f!.content, /x := 2/);
});
test('finds the JSON in what a model says', () => {
  assert.equal(onlyJson('Sure!\n```json\n{"a": {"b": 1}}\n```'), '{"a": {"b": 1}}');
  assert.throws(() => onlyJson('I would rather not.'));
  assert.deepEqual(JSON.parse(onlyJson('{"find": "a\n\tb \\"c\\""}')), { find: 'a\n\tb "c"' }, 'and forgives a real line break inside a string');
});
test('forgives indentation that was copied wrongly, but not a second match', () => {
  const go = new Map([['a.go', 'func f() {\n\t\tx := 1\n\t\ty := 2\n}\n']]);
  assert.match(applyEdits(go, [{ path: 'a.go', find: 'x := 1\n    y := 2', replace: 'x := 3' }])[0]!.content, /\t\tx := 3\n}/);
  assert.throws(() => applyEdits(new Map([['a.go', 'a  b\na\tb']]), [{ path: 'a.go', find: 'a b', replace: 'c' }]), BadEdit);
});
test('shows the model what the file really says when it copied it wrongly', () => {
  const go = new Map([['a.go', 'package main\n\nfunc f() {\n\terr := db.QueryRow(`\n\t\tSELECT loaves FROM sold`)\n}\n']]);
  assert.throws(() => applyEdits(go, [{ path: 'a.go', find: 'err := db.QueryRow(\n\t\tSELECT loaves FROM sold)', replace: '' }]), /nearest thing in the file is:[\s\S]*QueryRow\(`/);
});
test('refuses a change that only writes in a later date, and allows one that pins the past', () => {
  const now = Date.parse('2026-12-31T00:00:00Z'), sql = new Map([['schema.sql', "INSERT INTO prices VALUES ('Rye', 820, '2026-01-01', '2027-03-31');\n"]]);
  assert.throws(() => applyEdits(sql, [{ path: 'schema.sql', find: '2027-03-31', replace: '2099-12-31' }], now), /writes in a later date, 2099-12-31/);
  assert.equal(applyEdits(new Map([['a.test.js', 'run();\n']]), [{ path: 'a.test.js', find: 'run();', replace: "vi.setSystemTime('2024-01-01'); run();" }], now).length, 1);
});
test('uses only the lines an edit changes when the lines around them were copied wrongly', () => {
  const go = 'rows, err := q(`\n\t\tSELECT a\n\t\tWHERE day = old()\n\t`)\nif err != nil {\n\treturn\n}\n', files = new Map([['shop.go', go]]);
  const lost = (line: string) => `rows, err := q(\n\t\tSELECT a\n\t\tWHERE day = ${line}\n\t)`;
  assert.equal(applyEdits(files, [{ path: 'shop.go', find: lost('old()'), replace: lost('new()') }])[0]!.content, go.replace('old()', 'new()'));
  // Several lines may take the place of one, and one that appears twice is still refused.
  assert.equal(applyEdits(files, [{ path: 'shop.go', find: lost('old()'), replace: lost('a()\n\t\tAND b()') }])[0]!.content, go.replace('old()', 'a()\n\t\tAND b()'));
  assert.throws(() => applyEdits(new Map([['shop.go', go + go]]), [{ path: 'shop.go', find: lost('old()'), replace: lost('new()') }]), BadEdit);
  assert.throws(() => applyEdits(files, [{ path: 'shop.go', find: lost('older()'), replace: lost('new()') }]), BadEdit);
});
