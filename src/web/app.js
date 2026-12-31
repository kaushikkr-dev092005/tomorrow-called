import { DAY, calm, el, fmt, handwrite, lines, longDay, messageSlip, num, send, slip, stamp, svg } from './parts.js';
import { light } from './light.js';

const $ = (id) => document.getElementById(id);
const sky = light($('light'));
const state = await (await fetch('/api/state')).json();
const skew = state.now - Date.now(), lead = state.there ? state.there - state.now : 7 * DAY;
const now = () => Date.now() + skew;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Two clocks. The second is a reading from the traveller, counted on from there. */
const clock = (name) => document.querySelector(`[data-clock=${name}]`);
function tick() {
  for (const [who, t] of [['here', now()], ['there', now() + lead]]) {
    const local = { timeZone: undefined };
    clock(`${who}-day`).textContent = fmt(t, { ...local, weekday: 'short', day: 'numeric', month: 'short' });
    clock(`${who}-time`).textContent = fmt(t, { ...local, year: 'numeric' }) + ', ' + fmt(t, { ...local, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
}
tick(); setInterval(tick, 1000);

/* The pile of messages. New ones land on top; older ones stay underneath. */
const pile = $('pile');
pile.append(el('div', { class: 'pad' }));
function drop(node, write = true) {
  const old = [...pile.querySelectorAll('.slip')];
  for (const o of old.slice(0, -2)) o.remove();
  for (const o of old) { o.inert = true; o.setAttribute('aria-hidden', 'true'); }
  node.style.rotate = `${(old.length % 2 ? 1 : -1) * (0.7 + Math.random() * 1.1)}deg`;
  node.classList.add('drop'); pile.append(node);
  if (write) handwrite(node, 420);
}
const blank = () => { const s = slip({ to: 'you', at: 0, text: '' }); for (const f of s.querySelectorAll('.field .pen')) f.textContent = ''; s.classList.add('blank'); s.inert = true; return s; };
const messages = [...state.messages].sort((a, b) => (b.confirmedBy ? 1 : 0) - (a.confirmedBy ? 1 : 0) || a.breaksAt - b.breaksAt);

/* The rail. Near days get more room than far years, because that is where you can still act. */
const END = Date.UTC(2040, 0, 1), start = now(), reach = Math.log1p((END - start) / DAY / 7);
const place = (t) => Math.log1p(Math.max(0, t - start) / DAY / 7) / reach;
const timeAt = (x) => start + Math.expm1(x * reach) * 7 * DAY;
const rail = $('when'), flag = $('flag'), THUMB = 25.5;
const across = (x) => THUMB / 2 + x * ($('rail').clientWidth - THUMB);
const projects = state.rounds, trips = [];
const select = el('select', { 'aria-label': 'Project', onchange: () => { choices(); marks(); } }, projects.map((r) => el('option', { value: r.repo }, `the ${num(r.passed)} tests of ${r.repo}`)));
$('project').append(projects.length ? select : 'its tests.');
if (messages[0]) select.value = messages[0].repo;
let chosen = start;

function point(t, sweeps = 0) {
  const x = place(t), width = $('rail').clientWidth;
  rail.value = Math.round(x * 1000); rail.setAttribute('aria-valuetext', longDay(t));
  flag.textContent = fmt(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  flag.style.left = `${Math.max(78, Math.min(width - 78, across(x)))}px`;
  sky.set(t, sweeps); chosen = t;
}

function marks() {
  const w = $('rail').clientWidth, Y = 63, X = (t) => across(place(t)), out = [svg('line', { x1: 0, x2: w, y1: Y, y2: Y })];
  const anchor = (x) => (x < 40 ? 'start' : x > w - 40 ? 'end' : 'middle');
  const stops = [[start, 'Today'], [start + 30 * DAY, '1 month'], [start + 365 * DAY, '1 year'], ...(w > 620 ? [[Date.UTC(2030, 0, 1), '2030']] : []), [Date.UTC(2038, 0, 19), '2038']];
  for (const [t, text] of stops) out.push(svg('line', { x1: X(t), x2: X(t), y1: Y - 9, y2: Y + 38 }), svg('text', { x: X(t) < 40 ? 0 : X(t), y: 119, 'text-anchor': anchor(X(t)) }, text));
  out.push(svg('text', { class: 'lives', x: X(start + lead), y: w > 620 ? 119 : 136, 'text-anchor': 'middle' }, 'It lives here'));
  const seen = messages.filter((m) => m.repo === select.value).flatMap((m) => m.findings[0].probes);
  let last = -99;
  for (const p of [...seen, ...trips.filter((t) => t.repo === select.value)].sort((a, b) => a.at - b.at)) {
    const x = X(p.at); if (x - last < 9) continue; last = x;
    out.push(svg('path', p.outcome === 'fail' ? { class: 'no', d: `M${x - 6} ${Y - 7}l12 14m1-14l-13 14` } : { class: 'ok', d: `M${x - 6} ${Y}l5 6 8-13` }));
  }
  $('marks').replaceChildren(...out);
}

function choices() {
  const f = messages.find((m) => m.repo === select.value)?.findings[0];
  const list = [['Today', now], ...(f ? [['Just before it breaks', () => f.moment.after], ['Just after', () => f.moment.before]] : []), ['New Year 2028', () => Date.UTC(2028, 0, 1)], ['The day 32-bit time ends', () => 2 ** 31 * 1000]];
  const call = state.voice && navigator.mediaDevices && window.MediaRecorder && el('button', { type: 'button', class: 'call', onclick: () => ring(call) }, 'Call it back');
  $('quick').replaceChildren(...(call ? [call] : []), ...list.map(([text, t]) => el('button', { type: 'button', onclick: () => go(t()) }, text)));
}

/** How long until it breaks, said the way a person would. */
function timeLeft(ms) {
  if (ms < 60_000) return 'It has seconds left.';
  const [n, unit] = ms < 36e5 ? [ms / 6e4, 'minute'] : ms < 2 * DAY ? [ms / 36e5, 'hour'] : [ms / DAY, 'day'], whole = Math.floor(n);
  return `It has ${num(whole)} ${unit}${whole === 1 ? '' : 's'} left.`;
}

let busy = false;
function hold(on) { busy = on; rail.disabled = on; for (const b of document.querySelectorAll('.quick button, #line-form button, .ideas button')) b.disabled = on; }

/** Say a date out loud. It goes there, then answers. */
let tape;
async function ring(button) {
  if (tape) { tape.stop(); return; }
  if (busy) return;
  let mic; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { drop(slip({ to: 'you', at: now(), from: 'Your agent', of: 'next week', ticked: ['PLEASE CALL'], text: 'I couldn’t hear you. Allow the microphone and call again.' })); return; }
  const parts = []; tape = new MediaRecorder(mic); button.classList.add('on'); button.textContent = 'Say a date, then press to finish';
  tape.ondataavailable = (e) => parts.push(e.data);
  tape.onstop = async () => {
    for (const t of mic.getTracks()) t.stop();
    const type = tape.mimeType; tape = undefined; button.classList.remove('on'); button.textContent = 'Call it back';
    const res = await fetch(`/api/call?repo=${encodeURIComponent(select.value)}`, { method: 'POST', headers: { 'content-type': type }, body: new Blob(parts, { type }) });
    if (!res.ok) { drop(slip({ to: 'you', at: now(), from: 'Your agent', of: 'next week', ticked: ['WILL CALL AGAIN'], text: (await res.json()).message })); return; }
    const events = lines(res), first = (await events.next()).value;
    if (first?.at === undefined) { drop(slip({ to: 'you', at: now() + lead, from: 'Your agent', of: 'next week', ticked: ['PLEASE CALL'], text: first?.text ? `You said “${first.text}”. I need a date, like the 20th of April.` : 'The line was quiet. Say a date, like the 20th of April.' })); return; }
    await go(first.at, events);
  };
  tape.start(); setTimeout(() => tape?.stop(), 7000);
}

/** Sends the real computer to a date, and leaves its answer on the pile. */
async function go(at, answers) {
  if (busy || !projects.length) return;
  at = Math.round(Math.max(at, now() - 1000));
  const repo = select.value, project = repo.split('/')[1], sweeps = Math.abs(at - chosen) / DAY;
  hold(true); point(at, sweeps);
  const known = messages.find((m) => m.repo === repo);
  const waiting = setTimeout(() => { flag.textContent += ', travelling'; }, 350);
  try {
    for await (const e of answers ?? await send('/api/visit', { repo, at })) {
      if (e.type === 'error') throw new Error(e.message);
      if (e.type === 'voice') new Audio(`data:audio/mpeg;base64,${e.mp3}`).play().catch(() => {});
      if (e.type !== 'run') continue;
      trips.push({ repo, at, outcome: e.failed ? 'fail' : 'pass' });
      const total = num(e.passed + e.failed), names = e.failing.slice(0, 2).map((id) => id.split(/ > |::|\.(?=Test)/).at(-1).split(' ').at(-1));
      const text = e.failed
        ? `I’m here. ${num(e.failed)} of ${total} tests in ${project} fail: ${names.join(' and ')}${e.failed > 2 ? ' among them' : ''}.${known && at >= known.breaksAt ? ` They were fine until ${longDay(known.breaksAt)}.` : ''}`
        : `I’m here. All ${total} tests in ${project} pass.${known && at < known.breaksAt ? ` ${timeLeft(known.breaksAt - at)}` : ''}`;
      drop(slip({ to: 'you', at, from: 'Your agent', of: fmt(at, { month: 'long', year: 'numeric' }), ticked: ['RETURNED YOUR CALL', e.failed && 'URGENT'], text, foot: [`The tests took ${(e.ms / 1000).toFixed(1)} seconds there.`] }));
    }
  } catch (e) { drop(slip({ to: 'you', at: now(), from: 'Your agent', of: 'today', ticked: ['WILL CALL AGAIN'], text: `I couldn’t go. ${e.message}` })); }
  clearTimeout(waiting); hold(false); point(at); marks();
  if (pile.getBoundingClientRect().bottom < 120) pile.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
}
let settle;
rail.addEventListener('input', () => { const t = timeAt(rail.value / 1000); point(t, Math.abs(t - chosen) / DAY > .5 ? 1 : 0); });
rail.addEventListener('change', () => { clearTimeout(settle); settle = setTimeout(() => go(timeAt(rail.value / 1000)), 450); });
addEventListener('resize', () => { marks(); point(chosen); });

/* The year it has already lived. */
function year(y) {
  const count = y.failed.length, bad = y.failed.filter(Boolean).length, first = y.failed.findIndex(Boolean), begin = Date.UTC(y.year, 0, 1, 12);
  const name = y.repo.split('/')[1], early = y.livedAt < Date.UTC(y.year, 0, 1);
  $('year-title').textContent = `It has already lived through ${y.year}.`;
  $('year-text').textContent = `${early ? 'Before the year began' : `On ${longDay(y.livedAt)}`}, it ran the ${num(y.passed)} tests of ${name} at noon on every one of its ${count} days. ${bad ? `${count - bad} went well. ${bad} didn’t, starting on ${longDay(begin + first * DAY)}.` : 'Every day went well.'} Click a day to send it back there.`;
  const cells = [], home = Math.floor((now() + lead - Date.UTC(y.year, 0, 1)) / DAY);
  for (let m = 0; m < 12; m++) cells.push(el('b', { style: `--m:${m};--d:0` }, fmt(Date.UTC(y.year, m, 1), { month: 'short' })));
  y.failed.forEach((n, i) => {
    const at = begin + i * DAY, d = new Date(at), end = d.getUTCDay() % 6 === 0;
    cells.push(el('button', { type: 'button', tabindex: -1, class: `day${n ? ' bad' : ''}${end ? ' rest' : ''}${i === home ? ' here' : ''}`, style: `--m:${d.getUTCMonth()};--d:${d.getUTCDate()};--r:${((i * 37) % 23) - 11}deg`, title: `${longDay(at)}: ${n ? `${n} failed` : 'all passed'}`, onclick: () => { select.value = y.repo; choices(); marks(); pile.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' }); go(at); } }, String(d.getUTCDate())));
  });
  const pick = state.years.length > 1 ? el('select', { 'aria-label': 'Project', onchange: (e) => year(state.years.find((x) => x.repo === e.target.value)) }, state.years.map((x) => el('option', { value: x.repo, selected: x === y }, x.repo))) : el('strong', {}, y.repo);
  $('planner').replaceChildren(el('div', { class: 'planner-top' }, [el('b', {}, String(y.year)), pick]), el('div', { class: 'days' }, cells),
    el('div', { class: 'key' }, [el('span', {}, [el('span', { class: 'pen' }, '✓'), ' every test passed']), el('span', {}, [el('span', { class: 'pen red' }, '✗'), ' something failed']), el('span', {}, 'The red box is where it lives today.')]));
}
if (state.years.length) { $('year').hidden = false; year(state.years.find((y) => y.repo === messages[0]?.repo) ?? state.years[0]); }

/* The same run on two days, printed side by side. Every number comes from a real round. */
{
  const m = messages.find((x) => x.shape !== 'some-days'), r = m && projects.find((x) => x.repo === m.repo), f = m?.findings[0];
  if (r) {
    const row = (label, value, cls = 'mark') => [label.padEnd(9), cls === 'plain' ? value : el('mark', { class: cls }, value), '\n'];
    const print = (t, bad) => el('div', { class: 'fold' }, ['\n', ...row('date', stamp(t).slice(0, 19)), ...row('project', m.repo.split('/')[1], 'plain'), ...row('disk', 'same', 'plain'), ...row('network', 'off', 'plain'), '\n', ...row('passed', num(r.passed - bad), bad ? 'mark' : 'plain'), ...row('failed', String(bad), bad ? 'bad' : 'plain'), '\n', ...(bad ? m.findings.slice(0, 2).map((x) => `✗ ${x.id.split(' ').at(-1)}\n`) : ['No failures\n', '\n']), '\n']);
    $('prints').append(print(r.at, 0), print(f.moment.before, m.findings.length));
  }
}

/* A line of your own. */
$('answer').append(blank());
const IDEAS = ["new Date() < new Date('2027-03-01')", 'new Date().getDay() !== 6', 'Date.now() < 2 ** 31 * 1000'];
$('ideas').append(...IDEAS.map((code) => el('button', { type: 'button', onclick: () => { $('code').value = code; $('line-form').requestSubmit(); } }, code)));
$('line-form').addEventListener('submit', async (ev) => {
  ev.preventDefault(); if (busy) return;
  const code = $('code').value.trim(), out = $('answer'), tries = []; hold(true);
  const show = (o) => { const s = slip({ to: 'you', at: now() + lead, from: 'Your agent', of: 'next week', ...o }); s.classList.add('drop'); out.replaceChildren(s); handwrite(s, 420); };
  out.replaceChildren(el('p', {}, 'Off it goes…'));
  try {
    for await (const e of await send('/api/line', { code })) {
      if (e.type === 'error') throw new Error(e.message);
      if (e.type === 'run') { tries.push(e); out.replaceChildren(el('ul', { class: 'probes' }, tries.slice(-9).map((t) => el('li', {}, [stamp(t.at).slice(0, 19), ' ', el('b', { class: t.failed ? 'no' : '' }, t.failed ? '✗ false' : '✓ true')])))); }
      if (e.type !== 'line') continue;
      const m = e.moment, looked = `I looked at ${tries.length} different times.`;
      if (e.verdict === 'breaks') {
        const exact = m.landmark ?? m.before;
        show({ ticked: ['RETURNED YOUR CALL', exact - now() < 14 * DAY && 'URGENT'], text: `True today. It stops being true on ${longDay(exact)} at ${stamp(exact).slice(11)}.${e.shape === 'some-days' ? ' After that it comes and goes.' : ''}`, foot: [looked], more: [`True at ${stamp(m.after)}. False at ${stamp(m.before)}.`] });
      } else if (e.verdict === 'holds') show({ ticked: ['RETURNED YOUR CALL'], text: `Still true in ${fmt(e.until, { month: 'long', year: 'numeric' })}, and at every stop on the way.`, foot: [looked] });
      else if (e.verdict === 'false-today') show({ ticked: ['PLEASE CALL'], text: 'That’s already false today. Try something that’s true now.' });
      else show({ ticked: ['PLEASE CALL'], text: `I couldn’t run that. ${e.message}` });
    }
  } catch (e) { show({ ticked: ['WILL CALL AGAIN'], text: `I couldn’t go. ${e.message}` }); }
  hold(false);
});

/* Where it has been. */
if (projects.length) {
  $('record').hidden = false;
  const found = (repo) => messages.filter((m) => m.repo === repo).map((m) => el('div', {}, [`${m.findings.length} ${m.findings.length === 1 ? 'test breaks' : 'tests break'} on ${longDay(m.breaksAt)}`, ...(m.confirmedBy ? ['. ', el('a', { href: m.confirmedBy }, 'A person reported it too')] : [])]));
  $('rounds').append(...[...projects].sort((a, b) => b.found - a.found || b.passed - a.passed).map((r) => el('tr', {}, [el('td', {}, el('a', { href: `https://github.com/${r.repo}` }, r.repo)), el('td', { class: 'n' }, num(r.passed)), el('td', { class: 'n' }, num(r.runs)), el('td', {}, r.found ? found(r.repo) : 'Nothing breaks')])));
}

/* Arrival: a week goes by, and the message lands. */
choices(); marks(); point(start);
if (messages[0] && !calm.matches) {
  await wait(500);
  const t0 = performance.now(), LONG = 1900; sky.set(start + lead, 1);
  await new Promise((done) => { const step = (t) => { const k = Math.min(1, (t - t0) / LONG), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; const at = start + lead * e; rail.value = Math.round(place(at) * 1000); flag.textContent = fmt(at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); flag.style.left = `${Math.max(78, across(place(at)))}px`; if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
}
chosen = start + lead; if (messages[0]) drop(messageSlip(messages[0], now())); else point(start);
document.documentElement.dataset.ready = 'yes';
