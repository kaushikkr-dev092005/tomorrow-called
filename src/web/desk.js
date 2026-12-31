import { el, lines, messageSlip, fmt } from './parts.js';
import { light } from './light.js';
light(document.getElementById('light'));
const $ = (id) => document.getElementById(id), log = $('log');
const post = (path, body) => fetch(`/api/${path}`, { method: 'POST', headers: { 'x-desk': 'yes' }, body: JSON.stringify(body) });
const write = (text) => { log.hidden = false; log.append(text + '\n'); log.scrollTop = log.scrollHeight; };
const at = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

async function run(button, path, body) {
  button.disabled = true; log.replaceChildren();
  try {
    const res = await post(path, body);
    if (!res.ok) throw new Error((await res.json()).message);
    for await (const e of lines(res)) {
      if (e.type === 'step') write(e.text);
      if (e.type === 'run') write(`${at(e.at)}  ${e.passed} pass, ${e.failed} fail`);
      if (e.type === 'error') write(`Problem: ${e.message}`);
      if (e.type === 'day' && new Date(e.at).getUTCDate() === 1) write(`${at(e.at).slice(0, 7)}  ${e.failed ? `${e.failed} fail` : 'all pass'}`);
      if (e.type === 'report') write(`Done: ${e.report.findings.length} found in ${e.report.runs} runs`);
    }
  } catch (e) { write(`Problem: ${e.message}`); }
  button.disabled = false; await load();
}

async function load() {
  const d = await (await fetch('/api/desk')).json();
  const has = (...names) => names.some((n) => d.connectors.includes(n));
  $('links').textContent = !has('github') ? 'Connect GitHub to this Sprite in the Fly.io dashboard, then come back and add a repository.'
    : `GitHub is connected. ${has('claude', 'anthropic') ? 'Claude can draft fixes.' : 'Connect Claude to have fixes drafted.'} ${has('deepgram') ? 'Messages are spoken by Deepgram.' : 'Connect Deepgram to hear messages.'}`;
  $('watched').replaceChildren(...d.watched.map((w) => {
    const r = d.rounds.find((x) => x.repo.toLowerCase() === w.name.toLowerCase());
    const go = el('button', { class: 'act', type: 'button', onclick: () => run(go, 'round', { name: w.name }) }, 'Go ahead now');
    const next = new Date().getUTCFullYear() + 1, done = d.years.some((y) => y.repo === r?.repo && y.year === next);
    const year = el('button', { class: 'quiet', type: 'button', onclick: () => run(year, 'year', { name: w.name, year: next }) }, done ? `Live through ${next} again` : `Live through ${next}`);
    return el('tr', {}, [el('td', {}, w.name + (w.shown ? ' (public)' : '')), el('td', {}, r ? `${fmt(r.trueNow, { dateStyle: 'medium', timeStyle: 'short' })}: ${r.found} found` : 'Never'), el('td', {}, el('div', { class: 'set' }, [go, r && year, el('button', { class: 'quiet', type: 'button', onclick: async () => { await post('unwatch', { name: w.name }); load(); } }, 'Stop watching')]))]);
  }));
  $('messages').replaceChildren(...d.messages.map((m) => {
    const fix = !m.fix && el('button', { class: 'act', type: 'button', onclick: () => run(fix, 'fix', { id: m.id }) }, 'Draft a fix');
    const pr = m.fix && !m.fix.pullRequest && el('button', { class: 'act', type: 'button', onclick: async () => {
      pr.disabled = true; const res = await post('pull-request', { id: m.id }), out = await res.json();
      write(res.ok ? `Opened ${out.url}` : `Problem: ${out.message}`); load();
    } }, 'Open pull request');
    const s = messageSlip(m, Date.now(), [fix, pr]);
    if (m.fix) s.append(el('details', {}, [el('summary', {}, 'Read the change'), el('p', {}, m.fix.cause), ...m.fix.edits.map((e) => el('div', {}, [el('code', {}, e.path), el('div', { class: 'diff' }, e.content)]))]));
    return s;
  }));
}
$('add').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); await post('watch', { name: f.get('name').trim(), command: f.get('command').trim() || undefined, shown: !!f.get('shown') }); e.target.reset(); load(); });
load().then(() => { document.documentElement.dataset.ready = 'yes'; });
