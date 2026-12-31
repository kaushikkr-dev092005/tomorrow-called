// Opens the live page with the browser's clock moved, to see what a visitor will see on that day.
// The page trusts the server's time over the browser's, so that is moved too. What the Sprites find is still today's.
// Usage: node lab/on-day.mjs <url> <ISO date>
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const [url, day] = process.argv.slice(2), shift = Date.parse(day) - Date.now();
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tc-day-'))}`, 'about:blank']);
const port = await new Promise((r) => chrome.stderr.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) r(m[1]); }));
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0; const open = new Map(); const errors = []; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) open.get(d.id)(d.result); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.slice(0, 200)); };
const call = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await call('Page.enable'); await call('Runtime.enable');
await call('Page.addScriptToEvaluateOnNewDocument', { source: `{const R=Date;globalThis.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+${shift})}static now(){return R.now()+${shift}}};const j=Response.prototype.json;Response.prototype.json=async function(){const v=await j.call(this);if(v&&v.lead&&v.now)v.now+=${shift};return v}}` });
const t0 = performance.now(); await call('Page.navigate', { url });
for (let i = 0; i < 200 && await run('document.documentElement.dataset.ready') !== 'yes'; i++) await new Promise((r) => setTimeout(r, 100));
const ready = performance.now() - t0; for (let i = 0; i < 200 && !(await run("!!document.querySelector('.entry') && !!document.querySelector('.then .day')?.textContent.trim()")); i++) await new Promise((r) => setTimeout(r, 50));
const full = performance.now() - t0; await new Promise((r) => setTimeout(r, 1200));
console.log(`${day.slice(0, 10)}: first paint ${((await run("performance.getEntriesByName('first-contentful-paint')[0]?.startTime")) / 1000).toFixed(2)}s, ringing ${(ready / 1000).toFixed(1)}s, all data ${(full / 1000).toFixed(1)}s`);
console.log('the phone says:', await run("document.querySelector('.lcd')?.getAttribute('aria-label') ?? document.querySelector('#phone').innerText.replace(/\\s+/g,' ').slice(0,60)"));
console.log('window dates:', await run("[...document.querySelectorAll('.pane .day')].map(d=>d.textContent).join(' | ')"));
console.log('buttons:', await run("[...document.querySelectorAll('.try button, .speed button')].map(d=>d.textContent.trim()).join(' | ')"));
const lines = await run("[document.querySelector('#code').value,...[...document.querySelectorAll('#ideas button')].map(b=>b.textContent)].map(c=>{try{return c+'  => '+eval(c)}catch(e){return c+'  => '+e.message}}).join('\\n   ')"); console.log('example lines on that day:\n  ', lines);
console.log('book:', await run("[...document.querySelectorAll('.entry')].map(e=>e.innerText.replace(/\\s+/g,' ')).join('\\n      ')"));
console.log('page weight KB:', await run("Math.round(performance.getEntriesByType('resource').reduce((n,r)=>n+r.transferSize,0)/1024)"));
console.log('script errors:', errors.length ? errors : 'none');
console.log('words on the page:', await run("document.body.innerText.split(/\\s+/).length"));
ws.close(); chrome.kill();
