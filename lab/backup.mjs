// Builds docs/, a copy of the page for GitHub Pages that plays back a recording.   node lab/backup.mjs <recording.tar.gz>
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), at = (p) => new URL(p, root), docs = at('docs/');
// The films live in docs/ too, and are kept.
for (const f of existsSync(at('docs/')) ? readdirSync(at('docs/')) : []) if (!/^(?:film|walkthrough)\./.test(f)) rmSync(at(`docs/${f}`), { recursive: true, force: true });
mkdirSync(at('docs/recorded/'), { recursive: true });
cpSync(at('src/web/'), docs, { recursive: true, filter: (p) => !/desk\.(?:html|js)$/.test(p) });
cpSync(at('lab/replay.js'), at('docs/replay.js'));
writeFileSync(at('docs/recorded/r.tgz'), readFileSync(process.argv[2])); execFileSync('tar', ['-xzf', 'r.tgz'], { cwd: at('docs/recorded/') }); rmSync(at('docs/recorded/r.tgz')); writeFileSync(at('docs/.nojekyll'), '');
const edit = (p, f) => writeFileSync(at(p), f(readFileSync(at(p), 'utf8')));
edit('docs/index.html', (s) => s.replace(/(href|src)="\/(?!\/)/g, '$1="./').replace('<script type="module" src="./app.js">', '<script src="./replay.js"></script>\n<script type="module" src="./app.js">').replace(/<link rel="preload" href="[^"]*" as="fetch"[^>]*>\n/, '').replace('<title>', '<meta name="robots" content="noindex">\n<title>'));
edit('docs/style.css', (s) => s.replaceAll('url(/', 'url(./') + '\n.recording { position: relative; z-index: 12; padding: .5rem 1rem; background: var(--print); color: var(--chalk); text-align: center; font-size: .92rem; }\n');
console.log('docs/ is ready');
