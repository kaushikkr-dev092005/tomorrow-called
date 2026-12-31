// Screenshots through Chrome's own protocol, so the page can be driven before the picture is taken.
// Usage: node lab/shoot.mjs <url> <out.png> <width> <height> [full] [js to run first] [ms to wait after]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, out, w, h, full, js = '', after = '0'] = process.argv.slice(2);
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tc-shot-'))}`, 'about:blank']);
const port = await new Promise((r) => chrome.stderr.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) r(m[1]); }));
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0; const open = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { open.get(d.id)(d.result ?? d.error); } else if (d.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') console.log('LOG', d.params.entry.text); };
const call = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = (expression) => call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: +w < 700 });
if (process.env.HOUR) await call('Page.addScriptToEvaluateOnNewDocument', { source: `{const D=Date.prototype.getHours;Date.prototype.getHours=function(){return ${process.env.HOUR}}}` });
await call('Page.navigate', { url });
for (let i = 0; i < 120; i++) { if ((await run('document.documentElement.dataset.ready')).result?.value === 'yes') break; await new Promise((r) => setTimeout(r, 100)); }
await new Promise((r) => setTimeout(r, +(process.env.SETTLE ?? 3600)));
if (js) { const r = await run(`(async()=>{${js}})()`); if (r.exceptionDetails) console.log('JS', r.exceptionDetails.exception?.description); await new Promise((r) => setTimeout(r, +after)); }
console.log('overflow-x', (await run('document.documentElement.scrollWidth - innerWidth')).result.value);
let clip; if (full === 'full') { const { cssContentSize: c } = await call('Page.getLayoutMetrics'); await call('Emulation.setDeviceMetricsOverride', { width: +w, height: Math.ceil(c.height), deviceScaleFactor: 1, mobile: +w < 700 }); await new Promise((r) => setTimeout(r, 500)); }
writeFileSync(out, Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64')); ws.close(); chrome.kill();
