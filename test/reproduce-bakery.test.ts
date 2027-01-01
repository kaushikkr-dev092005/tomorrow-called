import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// A clean CI machine must actually rerun the experiment. Keep the basic suite
// usable by contributors who do not have a local PostgreSQL installation.
if (process.env.GITHUB_ACTIONS === 'true' || process.env.TC_REPLAY === '1') {
  test('reproduce the recorded fresh and still-open shops from source', () => {
    const root = new URL('../',import.meta.url);
    let path = process.env.PATH || '';
    try {
      const pg = execFileSync('pg_config', ['--bindir'], {encoding: 'utf8', stdio:['ignore','pipe','ignore']}).trim();
      path += ':' + pg;
    } catch { /* PostgreSQL can also be on PATH directly. */ }
    const output = execFileSync('python3', ['lab/repair-replay.py'], {
      cwd:root, encoding:'utf8', timeout:300_000, env:{...process.env,PATH:path,TZ:'UTC'}
    });
    const recorded = JSON.parse(readFileSync(new URL('src/web/repair-log.json',root),'utf8'));
    const rerun = JSON.parse(output);
    // Go includes non-deterministic timings in each verbose log. Compare
    // the individual outcomes, source hashes, dates and shop observations.
    const results = (x: typeof recorded) => JSON.parse(JSON.stringify(
      {source:x.source,opened:x.opened,runs:x.runs}, (k,v) => k === 'log' ? undefined : v));
    assert.deepEqual(results(rerun),results(recorded));
    for (const policy of ['startup','effective']) {
      const run = rerun.runs[policy];
      const july = run.continuous.find((v:{at:string}) => v.at.startsWith('2028-07-02'));
      console.info(policy, run.fresh.length * 5, 'fresh checks passed. Still open on',july.at,'prices (cents)',july.prices);
    }
    console.info(rerun.go,rerun.postgres);
  });
}
