// node:test reporter: one JSON line per test, named "file > suite > test".
import { relative } from 'node:path';

export default async function* report(source) {
  const open = [];
  for await (const { type, data } of source) {
    if (type === 'test:start') { open.length = data.nesting; open[data.nesting] = data.name; }
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    if (data.details?.type === 'suite') continue;
    const file = data.file ? relative(process.cwd(), data.file) : '';
    const name = [...open.slice(0, data.nesting), data.name].join(' > ');
    if (name === file || name === data.file) continue;
    const err = data.details?.error;
    yield JSON.stringify({
      id: `${file} > ${name}`, file,
      outcome: data.skip !== undefined || data.todo !== undefined ? 'skip' : type === 'test:pass' ? 'pass' : 'fail',
      message: err ? String(err.cause?.stack ?? err.cause ?? err.message).slice(0, 4000) : undefined,
    }) + '\n';
  }
}
