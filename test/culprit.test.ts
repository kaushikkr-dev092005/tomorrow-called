import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dateLiterals, findCulprit, fits, sealedDates } from '../src/ahead/culprit.ts';

const at = (s: string) => Date.parse(s);
const only = (s: string) => dateLiterals(s).map((d) => new Date(d.at).toISOString());

test('reads the date formats people actually write', () => {
  assert.deepEqual(only('expires=Sun, 18-Apr-2027 21:06:29 GMT'), ['2027-04-18T21:06:29.000Z']);
  assert.deepEqual(only('datetime(2027, 1, 3)'), ['2027-01-03T00:00:00.000Z']);
  assert.deepEqual(only('new Date(2027, 0, 3)'), ['2027-01-03T00:00:00.000Z']);
  assert.deepEqual(only('time.Date(2027, time.January, 6, 0, 0, 0, 0, time.UTC)'), ['2027-01-06T00:00:00.000Z']);
  const jwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from('{"exp":1799141840}').toString('base64url')}.x`;
  assert.deepEqual(only(jwt), ['2027-01-05T09:37:20.000Z']);
});

test('points at the exact line, and prefers it to a looser match nearby', () => {
  const repo = mkdtempSync(join(tmpdir(), 'tc-')); mkdirSync(join(repo, 'test/data'), { recursive: true });
  writeFileSync(join(repo, 'test/cookie.test.js'), "// written 2027-04-18\n");
  writeFileSync(join(repo, 'test/data/parser.js'), "x\ny\n'expires=Sun, 18-Apr-2027 21:06:29 GMT'\n");
  const c = findCulprit(repo, 'test/cookie.test.js', { after: at('2027-04-18T21:06:20Z'), before: at('2027-04-18T21:06:35Z') });
  assert.deepEqual([c?.file, c?.line], ['test/data/parser.js', 3]);
});

test('says nothing when no date fits', () => {
  const [d] = dateLiterals('2026-05-05');
  assert.equal(fits(d!, { after: at('2027-04-18T00:00:00Z'), before: at('2027-04-18T00:01:00Z') }), undefined);
});

test('reads expiry dates inside certificates, sealed or as PEM', () => {
  const der = Buffer.concat([Buffer.from([0x30, 0x1e, 0x17, 0x0d]), Buffer.from('240318100000Z'), Buffer.from([0x18, 0x0f]), Buffer.from('20290318100000Z')]);
  const want = ['2024-03-18T10:00:00.000Z', '2029-03-18T10:00:00.000Z'];
  assert.deepEqual(sealedDates(der).map((d) => new Date(d.at).toISOString()), want);
  const pem = `-----BEGIN CERTIFICATE-----\n${der.toString('base64')}\n-----END CERTIFICATE-----`;
  assert.deepEqual(sealedDates(Buffer.from(pem)).map((d) => new Date(d.at).toISOString()), want);
  const repo = mkdtempSync(join(tmpdir(), 'tc-')); mkdirSync(join(repo, 'ts/testdata'), { recursive: true });
  writeFileSync(join(repo, 'ts/testdata/token.p7s'), der);
  assert.equal(findCulprit(repo, 'ts/a_test.go', { after: at('2029-03-18T09:59:57Z'), before: at('2029-03-18T10:00:01Z') })?.file, 'ts/testdata/token.p7s');
});

test('at New Year, points at last year written down, and not at a date in some other test', () => {
  const repo = mkdtempSync(join(tmpdir(), 'tc-')); mkdirSync(join(repo, 'test')); mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'test/other.test.ts'), "const ny = '2027-01-01T00:00:00Z'\n");
  writeFileSync(join(repo, 'src/index.html'), '<p>\n<input value="new Date().getFullYear() === 2026">\n');
  const newYear = { after: at('2026-12-31T23:59:58Z'), before: at('2027-01-01T00:00:00Z'), landmark: at('2027-01-01T00:00:00Z') };
  const c = findCulprit(repo, 'test/page.test.ts', newYear, 'AssertionError [ERR_ASSERTION]: new Date().getFullYear() === 2026\n\nfalse !== true');
  assert.deepEqual([c?.file, c?.line, c?.text], ['src/index.html', 2, '2026']);
  assert.equal(findCulprit(repo, 'test/page.test.ts', { after: at('2027-05-01T00:00:00Z'), before: at('2027-05-01T00:00:03Z') }, 'nothing to go on'), undefined);
});
