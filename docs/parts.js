export const DAY = 86_400_000;
export const fmt = (t, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(t);
export const longDay = (t) => fmt(t, { day: 'numeric', month: 'long', year: 'numeric' });
export const stamp = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
export const num = (n) => n.toLocaleString('en');
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Text always goes in as text, so nothing from a repository can become markup. */
export function el(tag, attrs = {}, kids = [], node = document.createElement(tag)) {
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (v === true) node.setAttribute(k, ''); else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  node.append(...[kids].flat().filter((k) => k !== undefined && k !== null && k !== false));
  return node;
}
export const svg = (tag, attrs, kids) => el(tag, attrs, kids, document.createElementNS('http://www.w3.org/2000/svg', tag));

export async function* lines(res) {
  let rest = ''; const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) { const { value, done } = await reader.read(); if (done) break; const parts = (rest + value).split('\n'); rest = parts.pop(); for (const p of parts) if (p) yield JSON.parse(p); }
  if (rest.trim()) yield JSON.parse(rest);
}
export async function send(path, body, signal) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error((await res.json()).message);
  return lines(res);
}

const field = (label, value) => el('div', { class: 'field' }, [label, el('span', { class: 'pen' }, value)]);
const TICKS = ['TELEPHONED', 'PLEASE CALL', 'CAME TO SEE YOU', 'WILL CALL AGAIN', 'RETURNED YOUR CALL', 'URGENT'];

/** A message slip. `ticked` holds the boxes to tick, `at` is when it was written. */
export function slip({ to = 'you', at, from = 'Tomorrow', of = 'next week', ticked = [], text = '', foot = [], more }) {
  const blank = at === undefined;
  return el('article', { class: `slip${blank ? ' blank' : ''}`, inert: blank }, [
    el('h3', {}, 'WHILE YOU WERE OUT'),
    field('To', blank ? '' : to),
    el('div', { class: 'row' }, [field('Date', blank ? '' : fmt(at, { day: 'numeric', month: 'short', year: 'numeric' })), field('Time', blank ? '' : fmt(at, { hour: '2-digit', minute: '2-digit' }))]),
    el('div', { class: 'row' }, [field('M', blank ? '' : from), field('Of', blank ? '' : of)]),
    el('div', { class: 'ticks' }, TICKS.map((t) => el('span', {}, [t, ticked.includes(t) && el('i', { 'aria-label': 'ticked' }, '✓')]))),
    el('p', { class: 'note pen' }, text),
    (foot.length || more) && el('footer', {}, foot),
    more && el('details', {}, [el('summary', {}, 'The evidence'), el('ul', {}, more.filter(Boolean).map((m) => el('li', {}, m)))]),
  ]);
}

/** Writes on a slip at the speed somebody is speaking, or of a quick hand. */
export function write(node, text, seconds) {
  const note = node.querySelector('.note'), words = `${note.textContent ? ' ' : ''}${text}`.split(/(?<=\s)/), total = text.length || 1, ms = (seconds ?? text.length * 0.03) * 940;
  let gone = 0;
  for (const w of words) { const s = el('span', { class: calm.matches ? 'on' : '' }, w); note.append(s); setTimeout(() => s.classList.add('on'), (gone / total) * ms); gone += w.length; }
  return ms;
}

/** The slip for something the agent found. */
export function messageSlip(m, now, extra = [], text = m.text) {
  const f = m.findings[0], soon = m.breaksAt - now < 14 * DAY;
  return slip({
    to: `whoever looks after ${m.project}`, at: m.calledFrom, text,
    ticked: ['TELEPHONED', 'PLEASE CALL', !m.fix?.pullRequest && 'WILL CALL AGAIN', m.fix && 'RETURNED YOUR CALL', soon && 'URGENT'],
    foot: [m.confirmedBy && el('a', { href: m.confirmedBy }, 'A person reported this too'), m.fix?.pullRequest && el('a', { href: m.fix.pullRequest }, 'See the fix'), ...extra],
    more: [
      `Passed at ${stamp(f.moment.after)}. Failed at ${stamp(f.moment.before)}.`,
      f.culprit && el('span', {}, ['Likely cause: ', el('code', {}, f.culprit.text), ' in ', el('code', {}, `${f.culprit.file}:${f.culprit.line}`)]),
      ...m.findings.slice(0, 6).map((x) => el('code', {}, x.id ?? x.test?.id)),
    ],
  });
}
