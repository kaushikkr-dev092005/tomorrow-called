export const DAY = 86_400_000;
export const fmt = (t, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(t);
export const longDay = (t) => fmt(t, { day: 'numeric', month: 'long', year: 'numeric' });
export const stamp = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
export const num = (n) => n.toLocaleString('en');
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Text always goes in as text, so nothing from a repository can become markup. */
function build(node, attrs, kids) {
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  node.append(...[kids].flat().filter((k) => k !== undefined && k !== null && k !== false));
  return node;
}
export const el = (tag, attrs = {}, kids = []) => build(document.createElement(tag), attrs, kids);
export const svg = (tag, attrs = {}, kids = []) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, kids);

export async function* lines(res) {
  let rest = ''; const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) { const { value, done } = await reader.read(); if (done) break; const parts = (rest + value).split('\n'); rest = parts.pop(); for (const p of parts) if (p) yield JSON.parse(p); }
  if (rest.trim()) yield JSON.parse(rest);
}
export async function send(path, body) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).message);
  return lines(res);
}

const field = (label, value) => el('div', { class: 'field' }, [label, el('span', { class: 'pen' }, value)]);
const TICKS = ['TELEPHONED', 'PLEASE CALL', 'CAME TO SEE YOU', 'WILL CALL AGAIN', 'RETURNED YOUR CALL', 'URGENT'];

/** A message slip. `ticked` holds the boxes to tick, `at` is when it was written. */
export function slip({ to, at, from = 'Tomorrow', of = 'next week', ticked = [], text, foot = [], more }) {
  return el('article', { class: 'slip' }, [
    el('h3', {}, 'WHILE YOU WERE OUT'),
    field('To', to),
    el('div', { class: 'row' }, [field('Date', fmt(at, { day: 'numeric', month: 'short', year: 'numeric' })), field('Time', fmt(at, { hour: '2-digit', minute: '2-digit' }))]),
    el('div', { class: 'row' }, [field('M', from), field('Of', of)]),
    el('div', { class: 'ticks' }, TICKS.map((t) => el('span', {}, [t, ticked.includes(t) && el('i', { 'aria-label': 'ticked' }, '✓')]))),
    el('p', { class: 'note pen' }, text.split(/(?<=\s)/).map((w) => el('span', { class: 'on' }, w))),
    el('footer', {}, foot),
    more && el('details', {}, [el('summary', {}, 'The evidence'), el('ul', {}, more.filter(Boolean).map((m) => el('li', {}, m)))]),
  ]);
}

/** Writes the note a word at a time, at the speed of a quick hand. */
export function handwrite(node, delay = 0) {
  if (calm.matches) return;
  const words = [...node.querySelectorAll('.note span')];
  for (const w of words) w.classList.remove('on');
  let t = delay;
  for (const w of words) { setTimeout(() => w.classList.add('on'), t); t += 34 + w.textContent.length * 21; }
}

let playing;
export function playButton(voice, onplay) {
  const b = el('button', { class: 'ink', type: 'button', onclick: () => {
    if (playing) { const mine = playing.owner === b; playing.pause(); playing = undefined; if (mine) return; }
    playing = Object.assign(new Audio(`/voice/${voice}`), { owner: b });
    for (const e of ['pause', 'ended']) playing.addEventListener(e, () => { b.textContent = 'Hear the message'; });
    b.textContent = 'Stop'; playing.play(); onplay?.();
  } }, 'Hear the message');
  return b;
}

/** The slip for something the agent found. */
export function messageSlip(m, now, extra = []) {
  const f = m.findings[0], soon = m.breaksAt - now < 14 * DAY;
  const node = slip({
    to: `whoever looks after ${m.repo.split('/')[1]}`, at: m.calledFrom, text: m.text,
    ticked: ['TELEPHONED', 'PLEASE CALL', !m.fix?.pullRequest && 'WILL CALL AGAIN', m.fix && 'RETURNED YOUR CALL', soon && 'URGENT'],
    foot: [m.voice && playButton(m.voice, () => handwrite(node)), m.confirmedBy && el('a', { href: m.confirmedBy }, 'A person reported this too'), m.fix?.pullRequest && el('a', { href: m.fix.pullRequest }, 'See the fix'), ...extra],
    more: [
      `Passed at ${stamp(f.moment.after)}. Failed at ${stamp(f.moment.before)}.`,
      f.culprit && ['Likely cause: ', el('code', {}, f.culprit.text), ' in ', el('code', {}, `${f.culprit.file}:${f.culprit.line}`)],
      ...m.findings.slice(0, 6).map((x) => el('code', {}, x.id ?? x.test?.id)),
      m.fix && [el('b', {}, 'Fix: '), `${m.fix.summary} Checked at ${m.fix.checks.length} different times.`],
    ].map((x) => (Array.isArray(x) ? el('span', {}, x) : x)),
  });
  return node;
}
