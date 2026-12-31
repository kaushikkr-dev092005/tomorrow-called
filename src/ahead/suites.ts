/** Works out how a repository runs its tests, and reads the results one test at a time. */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { TestResult } from '../types.ts';

export interface Suite {
  name: string;
  /** Run once, online, at the true time. */
  prepare: string[][];
  /** `only` narrows the run to those tests, or to the files holding them. */
  command(only?: TestResult[]): string[];
  parse(run: { outDir: string; repo: string; code: number; output: string }): TestResult[];
}

const sh = (line: string) => ['bash', '-c', line];
const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const files = (only?: TestResult[]) => [...new Set((only ?? []).map((t) => t.file).filter((f): f is string => !!f))];

/** The same test can be reported twice, for example by its teardown. A failure wins. */
export function merge(results: TestResult[]): TestResult[] {
  const byId = new Map<string, TestResult>();
  for (const r of results) {
    const old = byId.get(r.id);
    if (!old || r.outcome === 'fail' || (old.outcome === 'skip' && r.outcome === 'pass')) byId.set(r.id, r);
  }
  return [...byId.values()];
}

export function parseJsonl(text: string): TestResult[] {
  return merge(text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as TestResult));
}

/** Jest and vitest share this format. */
export function parseJest(text: string, repo: string): TestResult[] {
  if (!text) return [];
  const report = JSON.parse(text) as { testResults: { name: string; message?: string; status?: string; assertionResults: { fullName: string; status: string; failureMessages?: string[] }[] }[] };
  return merge(report.testResults.flatMap((f): TestResult[] => {
    const file = relative(repo, f.name).replaceAll('\\', '/');
    if (!f.assertionResults.length && f.status === 'failed') return [{ id: file, file, outcome: 'fail', message: f.message?.slice(0, 4000) }];
    return f.assertionResults.map((a) => ({
      id: `${file} > ${a.fullName}`, file,
      outcome: a.status === 'passed' ? 'pass' : a.status === 'failed' ? 'fail' : 'skip',
      message: a.failureMessages?.join('\n').slice(0, 4000) || undefined,
    }));
  }));
}

/** `file` is the package's folder, ending in a slash, because Go names packages and not files. */
export function parseGo(output: string, module = ''): TestResult[] {
  const logs = new Map<string, string>();
  const results: TestResult[] = [];
  for (const line of output.split('\n')) {
    if (!line.startsWith('{')) continue;
    let e: { Action: string; Package?: string; Test?: string; Output?: string };
    try { e = JSON.parse(line); } catch { continue; }
    // Subtests roll up into their parent, which is what `-run` can select.
    if (!e.Test) continue;
    const id = `${e.Package}.${e.Test.split('/')[0]}`;
    if (e.Action === 'output') logs.set(id, ((logs.get(id) ?? '') + e.Output).slice(-4000));
    if (e.Test.includes('/')) continue;
    if (e.Action === 'pass' || e.Action === 'fail' || e.Action === 'skip') {
      results.push({ id, file: `${(e.Package ?? '').replace(module, '').replace(/^\//, '') || '.'}/`, outcome: e.Action, message: e.Action === 'fail' ? logs.get(id) : undefined });
    }
  }
  return merge(results);
}

export function detect(repo: string, reporters: string, custom?: string): Suite {
  if (custom) return exitCode(custom);
  const has = (f: string) => existsSync(join(repo, f));

  if (has('package.json')) {
    const pkg = JSON.parse(read(join(repo, 'package.json'))) as { scripts?: Record<string, string>; devDependencies?: Record<string, string>; dependencies?: Record<string, string> };
    const script = pkg.scripts?.test ?? '';
    const uses = (n: string) => new RegExp(`\\b${n}\\b`).test(script) || (!script && !!pkg.devDependencies?.[n]);
    const install = has('pnpm-lock.yaml') ? 'npx -y pnpm@10 install --frozen-lockfile'
      : has('yarn.lock') ? 'npx -y yarn@1 install --frozen-lockfile'
      : has('package-lock.json') ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund';
    const prepare = [sh(`${install} && if node -e 'process.exit(require("./package.json").scripts?.build?0:1)' 2>/dev/null; then npm run build || true; fi`)];
    if (uses('vitest')) return {
      name: 'vitest', prepare,
      command: (only) => sh(`vitest run ${quote(files(only))} --reporter=json --outputFile="$TC_OUT/results.json"`),
      parse: ({ outDir, repo }) => parseJest(read(join(outDir, 'results.json')), repo),
    };
    if (uses('jest')) return {
      name: 'jest', prepare,
      command: (only) => sh(`jest --json --outputFile="$TC_OUT/results.json" ${only ? `--runTestsByPath ${quote(files(only))}` : ''}`),
      parse: ({ outDir, repo }) => parseJest(read(join(outDir, 'results.json')), repo),
    };
    if (/node\b.*--test\b/.test(script)) {
      const line = script.replace(/--test\b/, `--test --test-reporter=${reporters}/tc-node.mjs --test-reporter-destination="$TC_OUT/results.jsonl"`);
      return { name: 'node:test', prepare, command: () => sh(line), parse: ({ outDir }) => parseJsonl(read(join(outDir, 'results.jsonl'))) };
    }
    if (script) return { ...exitCode('npm test --silent'), prepare };
  }

  if (has('go.mod')) return {
    name: 'go test',
    prepare: [sh('go mod download && go test -count=1 -run "^$" ./... >/dev/null 2>&1 || true')],
    command: (only) => only
      ? sh(`go test -json -count=1 -run '^(${only.map((t) => t.id.split('.').at(-1)).join('|')})$' ${quote(files(only).map((f) => `./${f.slice(0, -1)}`))}`)
      : sh('go test -json -count=1 ./...'),
    parse: ({ output }) => parseGo(output, /^module\s+(\S+)/m.exec(read(join(repo, 'go.mod')))?.[1]),
  };

  if (['pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt', 'pytest.ini'].some(has)) return {
    name: 'pytest',
    prepare: [sh([
      'uv venv -q --python 3.12 .venv', '. .venv/bin/activate', 'uv pip install -q pytest setuptools',
      'if [ -f pyproject.toml ] || [ -f setup.py ]; then uv pip install -q -e . ; for x in test tests testing dev; do uv pip install -q -e ".[$x]" 2>/dev/null || true; uv pip install -q --group $x 2>/dev/null || true; done; fi',
      'for f in requirements*.txt test-requirements*.txt tests/requirements*.txt requirements/*test*.txt; do if [ -f "$f" ]; then uv pip install -q -r "$f" 2>/dev/null || true; fi; done',
    ].join(' && '))],
    command: (only) => ['python', '-m', 'pytest', '-q', '-p', 'tc_report', '-p', 'no:cacheprovider', ...(only ?? []).map((t) => t.id)],
    parse: ({ outDir }) => parseJsonl(read(join(outDir, 'results.jsonl'))),
  };

  throw new Error('No test suite found. Give a command to run instead.');
}

/** Any command: exit code 0 is a pass. Works for backup scripts and cron jobs. */
function exitCode(line: string): Suite {
  return {
    name: line, prepare: [], command: () => sh(line),
    parse: ({ code, output }) => [{ id: line, outcome: code === 0 ? 'pass' : 'fail', message: code === 0 ? undefined : output.slice(-4000) }],
  };
}

const quote = (args: string[]) => args.map((a) => `'${a.replaceAll("'", `'\\''`)}'`).join(' ');
