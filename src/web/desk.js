import { el, fmt, lines, messageSlip, num } from './parts.js';
import { light } from './light.js';
light(document.getElementById('light'));
const $ = (id) => document.getElementById(id), log = $('log');
const post = (path, body) => fetch(`/api/${path}`, { method: 'POST', headers: { 'x-desk': 'yes' }, body: JSON.stringify(body) });
const say = (text) => { log.hidden = false; log.append(`${text}\n`); log.scrollTop = log.scrollHeight; };
const at = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

async function run(button, path, body) {
  button.disabled = true; log.replaceChildren(); say('Starting…');
  try {
    const res = await post(path, body);
    if (!res.ok) throw new Error((await res.json()).message);
    for await (const e of lines(res)) {
      if (e.type === 'step') say(e.text);
      if (e.type === 'run') say(`${at(e.at)}  ${e.passed} pass, ${e.failed} fail`);
      if (e.type === 'error') say(`Problem: ${e.message}`);
      if (e.type === 'day' && new Date(e.at).getUTCDate() === 1) say(`${at(e.at).slice(0, 7)}  ${e.failed ? `${e.failed} fail` : 'all pass'}`);
      if (e.type === 'report') say(`Done: ${e.report.findings.length} found in ${e.report.runs} runs`);
    }
    say('Finished.');
  } catch (e) { say(`Problem: ${e.message}`); }
  button.disabled = false; await load();
}

async function load() {
  const d = await (await fetch('/api/desk')).json(), has = (...names) => names.some((n) => d.connectors.includes(n)), next = new Date().getUTCFullYear() + 1;
  $('links').textContent = !has('github') ? 'Connect GitHub to this Sprite in the Fly.io dashboard, then come back and add a repository.'
    : `GitHub is connected. ${has('claude', 'anthropic') ? 'Claude drafts the fixes.' : has('openrouter') ? 'Free models draft the fixes.' : 'Connect a model to have fixes drafted.'} ${has('deepgram') ? 'Deepgram does the talking.' : 'Connect Deepgram to hear it speak.'}`;
  $('watched').replaceChildren(...d.watched.map((w) => {
    const r = d.rounds.find((x) => x.repo === w.key), mine = d.messages.filter((m) => m.repo === w.key), fixed = mine.find((m) => m.fix)?.fix;
    const go = el('button', { class: 'act', type: 'button', onclick: () => run(go, 'round', { key: w.key }) }, 'Go ahead now');
    const mend = mine.length > 0 && d.canThink && el('button', { class: 'quiet', type: 'button', onclick: () => run(mend, 'mend', { key: w.key }) }, fixed ? 'Mend it again' : 'Mend it');
    const year = r && el('button', { class: 'quiet', type: 'button', onclick: () => run(year, 'year', { key: w.key, year: next }) }, `Live through ${next}`);
    return el('div', {}, [el('div', {}, [w.key, w.shown && ' (public)', el('small', {}, r ? `${num(r.passed)} tests pass. ${r.found} will break. Last there on ${fmt(r.trueNow, { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not sent ahead yet.')]), el('div', { class: 'set' }, [go, mend, year, el('button', { class: 'quiet', type: 'button', onclick: async () => { await post('unwatch', { key: w.key }); load(); } }, 'Stop watching')])]);
  }));
  $('messages').replaceChildren(...d.messages.map((m) => messageSlip(m, Date.now())));
  const seen = new Set(), fixes = d.messages.filter((m) => m.fix && !seen.has(m.repo) && seen.add(m.repo)); $('fixes').hidden = !fixes.length;
  $('changes').replaceChildren(...fixes.map((m) => {
    const f = m.fix, send = !f.pullRequest && el('button', { class: 'act', type: 'button', onclick: async () => { send.disabled = true; const res = await post('pull-request', { key: m.repo }), out = await res.json(); say(res.ok ? `Opened ${out.url}` : `Problem: ${out.message}`); load(); } }, 'Open this as a pull request');
    return el('article', { class: 'change' }, [el('h3', {}, m.repo), el('p', {}, `${f.summary} Written by ${f.model}. ${f.refused} earlier ${f.refused === 1 ? 'draft' : 'drafts'} refused.`), el('ul', {}, f.changes.map((c) => el('li', {}, `${c.cause} ${c.change}`))),
      el('p', {}, f.checks.map((c) => `${at(c.at)}: ${c.passed} pass, ${c.failed} fail`).join(' · ')), ...f.edits.map((e) => el('details', {}, [el('summary', {}, e.path), el('pre', {}, e.content)])), f.pullRequest ? el('a', { href: f.pullRequest }, 'See the pull request') : send]);
  }));
}
$('add').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target), v = (k) => f.get(k).trim() || undefined; await post('watch', { name: v('name'), folder: v('folder'), title: v('title'), command: v('command'), shown: !!f.get('shown') }); e.target.reset(); load(); });
load().then(() => { document.documentElement.dataset.ready = 'yes'; });
