// Films the real page being used, with the sound it really makes. Nothing is drawn afterwards except the pointer.
//   node lab/film.mjs <url> <out folder>     then: python lab/film.py <out folder> <film.mp4>
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, only] = process.argv.slice(2), W = 1440, H = 810, SCALE = 4 / 3; mkdirSync(join(out, 'frames'), { recursive: true });
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tc-film-'))}`, 'about:blank']);
const port = await new Promise((r) => chrome.stderr.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) r(m[1]); }));
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0, filming = false; const waiting = new Map(), frames = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)?.(d.result ?? d.error); waiting.delete(d.id); return; }
  if (d.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', d.params.exceptionDetails.exception?.description);
  if (d.method === 'Page.screencastFrame') { ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: d.params.sessionId } })); if (filming) { const n = String(frames.length).padStart(5, '0'); frames.push({ n, t: d.params.metadata.timestamp }); writeFileSync(join(out, 'frames', `${n}.jpg`), Buffer.from(d.params.data, 'base64')); } }
};
const call = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let mx = W * 0.42, my = H * 0.62;
const mouse = (type, more = {}) => call('Input.dispatchMouseEvent', { type, x: mx, y: my, button: more.button ?? 'none', buttons: more.buttons ?? 0, clickCount: more.clickCount ?? 0 });
async function moveTo(x, y, ms = 700, buttons = 0) { const x0 = mx, y0 = my, t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; mx = x0 + (x - x0) * e; my = y0 + (y - y0) * e; await mouse('mouseMoved', { buttons, button: buttons ? 'left' : 'none' }); if (k === 1) return; await wait(12); } }
const spot = (sel, i = 0, fx = 0.5, fy = 0.5) => run(`(()=>{const r=document.querySelectorAll(${JSON.stringify(sel)})[${i}].getBoundingClientRect();return [r.left+r.width*${fx},r.top+r.height*${fy}]})()`);
async function press(sel, i = 0, ms = 650, fx, fy) { await moveTo(...await spot(sel, i, fx, fy), ms); await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); await wait(70); await mouse('mouseReleased', { button: 'left', clickCount: 1 }); }
const until = async (js, ms = 40_000) => { const t0 = performance.now(); while (!(await run(js))) { if (performance.now() - t0 > ms) throw new Error(`gave up waiting for ${js}`); await wait(80); } };
const scrollTo = (sel, ms, up = 0) => run(`new Promise((done)=>{const a=scrollY,b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top+scrollY-${up},t0=performance.now();const s=(t)=>{const k=Math.min(1,(t-t0)/${ms}),e=k<.5?4*k**3:1-(2-2*k)**3/2;scrollTo({top:a+(b-a)*e,behavior:'instant'});k<1?requestAnimationFrame(s):done()};requestAnimationFrame(s)})`);

await call('Page.enable'); await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
await call('Page.addScriptToEvaluateOnNewDocument', { source: `{const h=Date.prototype.getHours;Date.prototype.getHours=function(){return ${process.env.HOUR ?? 10}};addEventListener('DOMContentLoaded',()=>{const c=document.createElement('div');c.id='pointer';c.style.cssText='position:fixed;left:0;top:0;width:26px;height:32px;z-index:99;pointer-events:none;filter:drop-shadow(0 2px 2px #0007)';c.innerHTML='<svg viewBox="0 0 26 32"><path d="M2 2v23l6-5 4 10 5-2-4-10h8z" fill="#fff" stroke="#111" stroke-width="1.8" stroke-linejoin="round"/></svg>';document.body.append(c);addEventListener('pointermove',(e)=>{c.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'},{capture:true});addEventListener('mousemove',(e)=>{c.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'},{capture:true})})}` });
await call('Emulation.setLocaleOverride', { locale: 'en-GB' });
await call('Page.navigate', { url }); await until("document.documentElement.dataset.ready==='yes'"); await until("!!document.querySelector('.speed button') && !!document.querySelector('.try button')"); await wait(1200);
await run(`import('/sound.js').then((s)=>{const r=new MediaRecorder(s.tap(),{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:160000});window.__parts=[];r.ondataavailable=(e)=>__parts.push(e.data);window.__rec=r})`);
await call('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * SCALE, maxHeight: H * SCALE, everyNthFrame: 1 });
const t0 = await run("new Promise((r)=>{__rec.onstart=()=>r(Date.now()/1000);__rec.start()})"); filming = true;
// The bell only sounds once the page has been touched, so ring it again now that it has.
await run(`import('/sound.js').then((s)=>{window.__bell=s.bell()})`); await mouse('mouseMoved');

/** Where the slider's handle sits for a day, the same way the page works it out. */
const slot = async (day) => run(`(()=>{const r=document.querySelector('.sill input').getBoundingClientRect(),h=1.9*parseFloat(getComputedStyle(document.documentElement).fontSize),n=Math.floor(Date.now()/864e5)*864e5,f=Math.log1p((Date.parse('${day}')-n)/864e5/7)/Math.log1p((Date.UTC(2039,11,31)-n)/864e5/7);return [r.left+h/2+f*(r.width-h),r.top+r.height/2]})()`);
const down = () => mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 }), up = () => mouse('mouseReleased', { button: 'left', clickCount: 1 });
const dial = async (digits) => { for (const k of digits) await press(`.key[data-key="${k}"]`, 0, 135); };
const hungUp = () => until("document.querySelector('#phone').dataset.state==='idle'", 60_000);

const shots = {
  async answer() { await wait(2300); await moveTo(...await spot('.handset', 0, 0.5, 0.45), 850); await run('__bell()'); await down(); await wait(70); await up(); await moveTo(W * 0.4, H * 0.86, 900); await hungUp(); await wait(250); },
  async dial() { await dial('01042027'); await moveTo(W * 0.4, H * 0.86, 800); await until("document.querySelector('#phone').dataset.state==='talking'"); await hungUp(); },
  async windows() {
    await scrollTo('.windows .panes', 1300, 40); const [x, y] = await slot(new Date(Date.now() + 6048e5).toISOString().slice(0, 10)); await run("document.querySelector('.sill input').value"); const from = await run("(()=>{const i=document.querySelector('.sill input'),r=i.getBoundingClientRect(),h=1.9*parseFloat(getComputedStyle(document.documentElement).fontSize);return [r.left+h/2+i.value/1000*(r.width-h),r.top+r.height/2]})()");
    await moveTo(...from, 700); await down(); await moveTo(x, y, 1500, 1); await wait(500); await moveTo(...await slot('2027-04-01'), 3000, 1); await wait(1900); await moveTo(...await slot('2027-06-20'), 1300, 1); await wait(1500); await moveTo(...await slot('2028-02-28'), 1500, 1); await up();
    await press('.try button', 2, 600); await until("/didn/.test(document.querySelector('.then .found').textContent)"); await wait(2600); if (await run("!document.querySelector('.mend').hidden")) { await press('.mend input', 0, 700); await wait(2600); }
  },
  async year() { await scrollTo('#year', 1400, 10); await wait(2300); },
  async past() { await scrollTo('.desk', 1500, 0); await dial('04071998'); await moveTo(W * 0.4, H * 0.86, 700); await wait(500); await hungUp(); await wait(700); },
};
for (const name of (only ?? 'answer,dial,windows,year,past').split(',')) { const a = (Date.now() / 1000 - t0).toFixed(1); await shots[name](); console.log(`${name}: ${a}s to ${(Date.now() / 1000 - t0).toFixed(1)}s`); }
filming = false; await call('Page.stopScreencast');
const sound = await run("new Promise((r)=>{__rec.onstop=async()=>{const b=new Blob(__parts),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));r(btoa(s))};__rec.stop()})");
writeFileSync(join(out, 'sound.webm'), Buffer.from(sound, 'base64')); writeFileSync(join(out, 'frames.json'), JSON.stringify({ t0, frames }));
console.log(`${frames.length} frames over ${(frames.at(-1).t - frames[0].t).toFixed(1)}s: ${(frames.length / (frames.at(-1).t - frames[0].t)).toFixed(1)} a second`); ws.close(); chrome.kill();
