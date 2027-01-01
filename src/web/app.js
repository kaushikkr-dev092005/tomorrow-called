import { DAY, calm, el, fmt, longDay, messageSlip, num, send, slip, stamp, write } from './parts.js';
import { showReplay, showHistory } from './repair.js';
import { light } from './light.js';
import { Phone, figures, short } from './phone.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id);
showReplay($('replay'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sky = light($('light'));
let skew = 0, lead = 7 * DAY, state;
const now = () => Date.now() + skew, noon = (t) => Math.floor(t / DAY) * DAY + DAY / 2, iso = (t) => new Date(t).toISOString().slice(0, 10);

/* Two clocks that agree about everything but the date. */
const hands = [...document.querySelectorAll('.clock')].map((c) => ['.h', '.m', '.s'].map((s) => c.querySelector(s)));
function tick() {
  const d = new Date(now()), s = d.getSeconds(), m = d.getMinutes() + s / 60, turns = [(d.getHours() % 12 + m / 60) * 30, m * 6, s * 6];
  for (const h of hands) h.forEach((hand, i) => hand.setAttribute('transform', `rotate(${turns[i].toFixed(1)})`));
  for (const [who, t] of [['here', now()], ['there', now() + lead]]) { const box = document.querySelector(`[data-day=${who}]`); box.textContent = String(new Date(t).getDate()); }
}
tick(); setInterval(tick, 1000);

/* The pad. New slips land on top, and older ones stay underneath. */
const pile = $('pile'); pile.append(slip({}));
function drop(node) {
  const old = [...pile.querySelectorAll('.slip')]; for (const o of old.slice(0, -2)) o.remove();
  for (const o of old) { o.inert = true; o.setAttribute('aria-hidden', 'true'); }
  node.style.rotate = `${((old.length % 2 ? 1 : -1) * (0.5 + Math.random())).toFixed(2)}deg`; node.classList.add('drop'); pile.append(node);
  // On a small screen the pad is under the telephone, so bring what is being written into view.
  if (innerWidth < 700 && phone.state !== 'missed') setTimeout(() => pile.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'end' }), 350);
  return node;
}

/* Every sentence is fetched before it is needed, and played one after another. */
const kept = new Map();
const audio = (url) => { if (!kept.has(url)) kept.set(url, fetch(url).then((r) => (r.ok ? r.arrayBuffer() : undefined), () => undefined)); return kept.get(url); };
const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
let live;
/** Says one sentence and writes it down, or only writes it when there is no voice. */
async function sentence(call, node, text, mp3) {
  if (call.over) return;
  const voice = mp3 && await sound.speak(mp3.slice(0)).catch(() => undefined);
  if (call.over) { voice?.stop(); return; }
  const ms = node ? write(node, text, voice?.seconds) : 0; call.stop = voice?.stop;
  await Promise.race([voice ? voice.ended : wait(Math.max(ms, 900)), call.cut]);
}
function newCall() { live?.end(); const call = { over: false }; call.cut = new Promise((r) => { call.end = () => { call.over = true; call.stop?.(); call.abort?.abort(); r(); }; }); live = call; return call; }

const phone = new Phone($('phone'), {
  answer, hangUp: () => live?.end(), operator,
  call: (t, repo) => { if (t === undefined) return refuse('never', 'NO SUCH DATE'); if (t < noon(now()) - DAY / 2) return refuse('past', 'NOT IN SERVICE'); if (noon(t) === noon(now())) return refuse('today', 'LINE ENGAGED'); if (t > Date.UTC(2039, 11, 31, 23)) return refuse('unassigned', 'NOT CONNECTED'); return ring(noon(t), undefined, repo); },
}, now);

const SAYS = {
  hello: 'Operator. What date, please?', through: 'Thank you. Putting you through.', past: 'I’m sorry. That date is no longer in service. Please try a later one.', never: 'I’m sorry. There is no such date. Please check your calendar and dial again.',
  unassigned: 'I’m sorry. That date has not been connected yet.', today: 'That’s today. You’re already there.', unheard: 'I’m sorry, I didn’t catch a date. Try: the twentieth of April.', engaged: 'I’m sorry. All of our lines are busy. Please try again in a minute.',
};
const operatorSlip = () => drop(slip({ at: now(), from: 'The operator', of: 'the exchange', ticked: ['TELEPHONED'] }));
async function refuse(name, shown) {
  const call = newCall(); phone.set('calling'); phone.hint(''); phone.up(); phone.lcd.show(shown); await wait(350);
  if (name === 'today') { const stop = phone.keep(sound.busy()); await Promise.race([wait(1900), call.cut]); stop(); } else await Promise.race([wait(sound.sorry() * 1000), call.cut]);
  await sentence(call, operatorSlip(), SAYS[name], await audio(`/voice/${name}.mp3`)); await finish(call);
}
async function finish(call) { if (call.over) return; await Promise.race([wait(550), call.cut]); if (!call.over) { call.end(); phone.down(); phone.hint('now dial a date'); } }

/** Picks up. If nobody did in time, this plays what was left. */
async function answer() {
  const call = newCall(); document.title = 'Tomorrow Called'; phone.hint(''); phone.up(); phone.talking('NEXT WEEK');
  let s = await ready; const m = worst(), node = m && !pile.querySelector('.found-it') ? drop(messageSlip(m, now(), [], '')) : undefined; node?.classList.add('found-it');
  await Promise.race([wait(420), call.cut]);
  // Just after midnight what it was going to say is out of date, and is being said again.
  for (let i = 0; i < 12 && !s.incoming && !call.over; i++) { await wait(900); s = await (await fetch('/api/state')).json(); }
  const said = s.incoming?.lines ?? [], sounds = await Promise.all(said.map((l) => (l.file ? audio(`/said/${l.file}`) : undefined)));
  for (const [i, l] of said.entries()) { if (i === 1 && node && !call.over) write(node, m.text, m.text.length * 0.075); await sentence(call, undefined, l.text, sounds[i]); if (!sounds[i] && !call.over) await wait(l.text.length * 45); }
  await finish(call);
}

/** Rings a day, and lets whoever is there do the talking. */
async function ring(day, already, repo) {
  repo ??= state?.messages.filter(m => iso(m.breaksAt) === iso(day)).sort((a,b) => a.breaksAt - b.breaksAt)[0]?.repo;
  const call = already ?? newCall(), stopRinging = phone.calling(day), since = performance.now(); call.abort = new AbortController(); sky.set(day, 1); windows?.go(day);
  let node, talking = Promise.resolve(), first = true, result;
  // Test output and the greeting can arrive in either order.
  const showRun = () => {
    if (!node || !result || call.over) return;
    const { project, at, passed, failed, failing } = result;
    const round = state.rounds.find(r => repo ? r.repo === repo : r.project === project);
    const [owner, name] = round?.repo.split('/') ?? [];
    const source = round && /^[a-f0-9]{40}$/.test(round.sha) && name
      ? el('li', {}, el('a', { href: `https://github.com/${owner}/${name}/tree/${round.sha}`, target: '_blank', rel: 'noopener' }, `Latest scan · ${round.sha.slice(0, 8)} · ${num(round.passed)} passed`)) : null;
    node.append(el('details', {}, [
      el('summary', {}, `${project} · ${num(passed)} passed · ${num(failed)} failed`),
      el('ul', {}, [el('li', {}, `Original code tested at ${stamp(at)}.`), source,
        ...failing.map((id) => el('li', {}, el('code', {}, id)))])
    ]));
    result = undefined;
  };
  try {
    for await (const e of await send('/api/call', { day: iso(day), repo }, call.abort.signal)) {
      if (call.over) return;
      if (e.type === 'error') throw new Error(e.message);
      if (e.type === 'shop') call.at = e.at;
      if (e.type === 'run') {
        // Older workers omit the title. Never infer a project from the first directory row.
        const project = e.project ?? state.rounds.find(r => r.repo === repo)?.project;
        if (project) { result = {...e, project}; showRun(); }
      }
      if (e.type !== 'say') continue;
      if (first) {
        first = false; await Promise.race([wait(Math.max(0, 1500 - (performance.now() - since))), call.cut]); if (call.over) return;
        stopRinging(); phone.talking(short(day)); await wait(160); if (call.over) return;
        node = drop(slip({ at: call.at ?? day, from: 'Your agent', of: fmt(day, { month: 'long', year: 'numeric' }), ticked: ['RETURNED YOUR CALL'] }));
        showRun();
      }
      const mp3 = e.mp3 && decode(e.mp3); talking = talking.then(() => sentence(call, node, e.text, mp3));
    }
    await talking; await finish(call);
  } catch (e) {
    if (call.over) return;
    stopRinging(); const busy = /lot|busy|enough|Other/i.test(e.message); await sentence(call, operatorSlip(), busy ? SAYS.engaged : `I’m sorry. ${e.message}`, busy ? await audio('/voice/engaged.mp3') : undefined); await finish(call);
  }
}

/** Asks for the date out loud, listens until you stop, and puts you through. */
async function operator() {
  const call = newCall(); phone.set('calling'); phone.hint(''); phone.up(); phone.lcd.show('OPERATOR', 'WHAT DATE?');
  const asking = Promise.all([audio('/voice/hello.mp3'), navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => undefined)]), [hello, mic] = await asking, node = operatorSlip();
  await wait(250); await sentence(call, node, SAYS.hello, hello);
  if (!mic) { await sentence(call, node, 'I can’t hear you. Please allow the microphone, or dial it.', undefined); return finish(call); }
  if (call.over) { mic.getTracks().forEach((t) => t.stop()); return; }
  phone.lcd.show('LISTENING', 'SAY A DATE');
  const heard = await hear(mic, call); if (call.over) return;
  phone.lcd.show('ONE MOMENT');
  try {
    const res = await fetch('/api/hear', { method: 'POST', headers: { 'content-type': heard.type }, body: heard }), got = await res.json(); if (!res.ok) throw new Error(got.message);
    if (!got.day) { await sentence(call, node, SAYS.unheard, await audio('/voice/unheard.mp3')); return finish(call); }
    const day = Date.parse(`${got.day}T12:00:00Z`);
    node.append(el('p', {class:'heard-date'}, 'I heard “' + got.said + '” and selected ' + longDay(day) + '.'));
    phone.lcd.show('THANK YOU', short(day)); await sentence(call, node, SAYS.through, await audio('/voice/through.mp3')); if (call.over) return;
    if (day <= noon(now()) || day > Date.UTC(2039, 11, 31, 23)) { const past = day <= noon(now()); return refuse(past ? 'past' : 'unassigned', past ? 'NOT IN SERVICE' : 'NOT CONNECTED'); }
    await ring(day, call);
  } catch { await sentence(call, node, SAYS.engaged, await audio('/voice/engaged.mp3')); await finish(call); }
}
/** Records until about a second of quiet after some speech, or seven seconds at most. */
function hear(mic, call) {
  return new Promise((done) => {
    const rec = new MediaRecorder(mic), parts = [], ctx = new AudioContext(), ear = ctx.createAnalyser(), data = new Float32Array(ear.fftSize), t0 = performance.now(); let spoke = 0, lastLoud = 0;
    ctx.createMediaStreamSource(mic).connect(ear); rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => { clearInterval(watch); mic.getTracks().forEach((t) => t.stop()); ctx.close(); done(new Blob(parts, { type: rec.mimeType.split(';')[0] })); };
    const watch = setInterval(() => { ear.getFloatTimeDomainData(data); const loud = Math.sqrt(data.reduce((n, v) => n + v * v, 0) / data.length), t = performance.now(); if (loud > 0.018) { spoke += 60; lastLoud = t; } if (call.over || t - t0 > 7000 || (spoke > 240 && t - lastLoud > 1050)) { if (rec.state !== 'inactive') rec.stop(); } }, 60);
    rec.start();
  });
}

/* It rings before anything else has arrived. */
const from = new Date(now() + lead); phone.ring('INCOMING CALL', `${fmt(from, { weekday: 'short', timeZone: undefined })} ${fmt(from, { day: 'numeric', month: 'short', year: 'numeric', timeZone: undefined }).replace('Sept', 'Sep')}`);
document.title = '☎ Incoming call'; document.documentElement.dataset.ready = 'yes';
const later = import('./windows.js');
const ready = fetch('/api/state').then((r) => r.json()).then((s) => { state = s; skew = s.now - Date.now(); lead = s.lead; return s; });
const worst = () => [...state.messages].sort((a, b) => (b.confirmedBy ? 1 : 0) - (a.confirmedBy ? 1 : 0) || a.breaksAt - b.breaksAt)[0];
setTimeout(async () => { if (phone.state !== 'ringing') return; await ready; phone.quiet(); phone.set('missed'); phone.lcd.show('1 MISSED CALL', 'PICK UP TO HEAR'); phone.hint('it left you a note'); document.title = '(1) Tomorrow Called'; const m = worst(); if (m) { const node = drop(messageSlip(m, now(), [], '')); node.classList.add('found-it'); write(node, m.text); } }, 16_000);

let windows;
const s = await ready; tick();
showHistory($('machine-log'), s.messages.find(m => m.repo.endsWith('/tomorrow-called/shop') && m.fix));
for (const l of s.incoming?.lines ?? []) if (l.file) audio(`/said/${l.file}`);

/* Speed dial: the dates people should try first. */
{
  const y = new Date(now()).getUTCFullYear(), leap = [0, 1, 2, 3, 4].map((i) => y + i).find((v) => v % 4 === 0 && Date.UTC(v, 1, 29, 12) > now()), broke = worst();
  const list = [['next week', noon(now() + lead)], ['1 April', Date.UTC(2027, 3, 1, 12)], ...(broke ? [[fmt(broke.breaksAt, { day: 'numeric', month: 'long' }), noon(broke.breaksAt)]] : []), ['leap day', Date.UTC(leap, 1, 29, 12)], ['2038', Date.UTC(2038, 0, 19, 12)]].filter(([, t]) => t > now());
  $('speed').append(...list.map(([name, t]) => el('button', { type: 'button', onclick: () => phone.dial(t), 'aria-label': `Call ${longDay(t)}` }, el('span', {}, name))), ...(s.voice && navigator.mediaDevices && window.MediaRecorder ? [el('button', { type: 'button', onclick: () => { sound.wake(); operator(); } }, el('span', {}, 'operator'))] : []));
}

/* The rest of the page can wait until the browser has a moment. */
const { Windows } = await later;
windows = new Windows($('windows'), {
  now, moved: (t) => sky.set(t, 0.6), canMend: s.messages.some((m) => m.repo.endsWith('/shop') && m.fix),
  ask: async (day, { mended, fresh }) => { const r = await fetch(`/api/window?day=${day}${mended ? '&mended=1' : ''}${fresh ? '&live=1' : ''}`), got = await r.json(); if (!r.ok) throw new Error(got.message); return got; },
});
const jumpToShop = $('go-june');
jumpToShop.hidden = now() > Date.UTC(2027,5,15,12);
jumpToShop.onclick = () => {
  windows.go(Date.UTC(2027, 5, 15, 12));
  $('windows').scrollIntoView({behavior: calm.matches ? 'auto' : 'smooth'});
};
const goTo = (t, repo) => { $('phone').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' }); setTimeout(() => phone.dial(t, repo), calm.matches ? 0 : 550); };

/* The year it has already lived. */
function year(y) {
  const count = y.failed.length, bad = y.failed.filter(Boolean).length, first = y.failed.findIndex(Boolean), begin = Date.UTC(y.year, 0, 1, 12), early = y.livedAt < Date.UTC(y.year, 0, 1);
  $('year-title').textContent = `It has already lived through ${y.year}.`;
  $('year-text').textContent = `${early ? 'Before the year began' : `On ${longDay(y.livedAt)}`}, it ran the ${num(y.passed)} tests of ${y.project} at noon UTC on all ${count} days. ${bad ? `${count - bad} went well. ${bad} didn’t, starting on ${longDay(begin + first * DAY)}.` : 'Every day went well.'} On a failure date, the phone checks just after the change, even if the noon check passed.`;
  const cells = [], home = Math.floor((now() + lead - Date.UTC(y.year, 0, 1)) / DAY);
  for (let m = 0; m < 12; m++) cells.push(el('b', { style: `--m:${m};--d:0` }, fmt(Date.UTC(y.year, m, 1), { month: 'short' })));
  y.failed.forEach((n, i) => {
    const at = begin + i * DAY, d = new Date(at), end = d.getUTCDay() % 6 === 0;
    cells.push(el('button', { type: 'button', tabindex: -1, class: `day${n ? ' bad' : ''}${end ? ' rest' : ''}${i === home ? ' here' : ''}`, style: `--m:${d.getUTCMonth()};--d:${d.getUTCDate()};--r:${((i * 37) % 23) - 11}deg`, title: `${longDay(at)} at noon UTC: ${n ? `${n} failed` : 'all passed'}`, onclick: () => goTo(at, y.repo) }, String(d.getUTCDate())));
  });
  const pick = s.years.length > 1 ? el('select', { 'aria-label': 'Project', onchange: (e) => year(s.years.find((x) => x.repo === e.target.value)) }, s.years.map((x) => el('option', { value: x.repo, selected: x === y }, x.repo))) : el('strong', {}, y.repo);
  $('planner').replaceChildren(el('div', { class: 'planner-top' }, [el('b', {}, String(y.year)), pick]), el('div', { class: 'days' }, cells), el('div', { class: 'key-to' }, [el('span', {}, [el('span', { class: 'pen' }, '✓'), ' every test passed']), el('span', {}, [el('span', { class: 'pen red' }, '✗'), ' something failed']), el('span', {}, 'The red box is where it lives today.')]));
}
if (s.years.length) { $('year').hidden = false; year(s.years.find((y) => y.repo === worst()?.repo) ?? s.years[0]); }

/* A line of your own. */
{
  const { examples } = await import('./examples.js'), [first, ...rest] = examples(now()), code = $('code'), out = $('answer'); let busy = false;
  code.value = first; out.append(slip({}));
  $('ideas').append(...rest.map((c) => el('button', { type: 'button', onclick: () => { code.value = c; $('line-form').requestSubmit(); } }, c)));
  $('line-form').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (busy) return; busy = true;
    const tries = [], show = (text, o = {}) => { const n = slip({ at: now() + lead, from: 'Your agent', ticked: ['RETURNED YOUR CALL'], ...o }); n.classList.add('drop'); out.replaceChildren(n); write(n, text); };
    out.replaceChildren(el('ul', { class: 'probes' }, el('li', {}, 'Off it goes…')));
    try {
      for await (const e of await send('/api/line', { code: code.value.trim() })) {
        if (e.type === 'error') throw new Error(e.message);
        if (e.type === 'run') { tries.push(e); out.replaceChildren(el('ul', { class: 'probes' }, tries.slice(-9).map((t) => el('li', {}, [stamp(t.at).slice(0, 19), el('b', { class: t.failed ? 'no' : '' }, t.failed ? '✗ false' : '✓ true')])))); }
        if (e.type !== 'line') continue;
        const m = e.moment, foot = [`I ran ${tries.length} checks.`];
        if (e.verdict === 'breaks') { const t = m.before; show(`True today. I found a failure around ${longDay(t)} at ${stamp(t).slice(11)}.${e.shape === 'some-days' ? ' After that it comes and goes.' : ''}`, { ticked: ['RETURNED YOUR CALL', t - now() < 14 * DAY && 'URGENT'], foot, more: [`True at ${stamp(m.after)}. False at ${stamp(m.before)}.`] }); }
        else if (e.verdict === 'holds') show(`True at all ${tries.length} checks through ${fmt(e.until, { month: 'long', year: 'numeric' })}. A failure between checks is still possible.`, { foot });
        else show(e.verdict === 'false-today' ? 'That’s already false today. Try something that’s true now.' : `I couldn’t run that. ${e.message}`, { ticked: ['PLEASE CALL'] });
      }
    } catch (e) { show(`I couldn’t go. ${e.message}`, { ticked: ['WILL CALL AGAIN'] }); }
    busy = false;
  });
}

/* The same run on two days, printed side by side. Every number comes from a real round. */
{
  const m = worst(), r = m && s.rounds.find((x) => x.repo === m.repo);
  if (r) {
    const row = (label, value, cls = 'plain') => [label.padEnd(9), cls === 'plain' ? value : el('mark', { class: cls }, value), '\n'], bad = m.findings.length;
    const print = (t, n) => el('div', { class: 'fold' }, ['\n', ...row('date', stamp(t).slice(0, 19), 'mark'), ...row('project', m.project), ...row('disk', 'same'), ...row('network', 'off'), '\n', ...(n ? [...row('new fail', String(n), 'bad'), ...row('scope', 'confirmed tests')] : [...row('passed', num(r.passed)), ...row('scope', 'baseline')]), '\n', ...(n ? m.findings.slice(0, 2).map((x) => `✗ ${x.id.split(' ').at(-1)}\n`) : ['Original run\n', '\n']), '\n']);
    $('prints').append(print(r.at, 0), print(m.findings[0].moment.before, bad));
  }
}

/* What was mended, and on which days that was proven. */
{
  const fixed = s.messages.filter((m) => m.fix && m.repo.endsWith('/tomorrow-called/shop')).sort((a, b) => a.breaksAt - b.breaksAt), box = document.querySelector('.trial'), f = fixed[0]?.fix;
  // One test can break twice for different reasons, so each explanation is only used once.
  const told = new Set(), why = (m) => { const id = m.findings[0].id, fits = m.fix.changes.filter((c) => id.includes(c.test) || c.test.includes(id.split('.').at(-1))), c = fits.find((x) => !told.has(x.change)) ?? fits.at(-1); if (c) told.add(c.change); return c; };
  if (f) box.append(el('table', {}, [el('thead', {}, el('tr', {}, ['Broke on', 'What it changed', 'Before', 'After'].map((h) => el('th', {}, h)))), el('tbody', {}, fixed.slice(0, 6).map((m) => el('tr', {}, [el('td', { class: 'when' }, fmt(m.breaksAt, { day: 'numeric', month: 'short', year: 'numeric' })), el('td', {}, why(m)?.change ?? m.fix.summary), el('td', { class: 'pen red' }, '✗'), el('td', { class: 'pen' }, '✓')])))]),
    el('p', {}, [`Written by ${f.model.split('/').at(-1).replace(':free', '')}. ${f.refused ? `The future refused ${f.refused === 1 ? 'its first draft' : `${f.refused} drafts`} before this one. ` : ''}`, fixed[0].fix.pullRequest && el('a', { href: fixed[0].fix.pullRequest }, 'Read the pull request')]));
  else document.querySelector('#mending').hidden = true;
}

/* Dates worth calling. */
{
  const WHAT = { TestNothingIsFree: 'everything in the bakery is free', TestTheSaleHasNotAlreadyEnded: 'the bakery’s sale ends in −1 days', TestItTakesCards: 'the bakery’s card machine stops', TestTheShopOpens: 'the bakery doesn’t open, for one day', TestItTakesOrders: 'the bakery can’t write down orders' };
  const list = [...s.messages].filter((m) => m.breaksAt > now()).sort((a, b) => a.breaksAt - b.breaksAt), name = (m) => { const k = m.findings[0].id.split('.').at(-1); return WHAT[k] ?? `${m.findings.length === 1 ? 'a test' : `${m.findings.length} tests`} in ${m.project} ${m.findings.length === 1 ? 'breaks' : 'break'}`; };
  if (list.length) {
    $('book').hidden = false; const span = (t) => fmt(t, { month: 'long', year: 'numeric' }).toUpperCase(), years = Map.groupBy ? Map.groupBy(list, (m) => new Date(m.breaksAt).getUTCFullYear()) : list.reduce((g, m) => { const k = new Date(m.breaksAt).getUTCFullYear(); g.set(k, [...(g.get(k) ?? []), m]); return g; }, new Map());
    const free = list.find((m) => m.findings[0].id.endsWith('TestNothingIsFree'));
    $('leaf').append(el('header', {}, [el('span', {}, span(list[0].breaksAt)), el('h2', { id: 'book-title' }, 'Dates worth calling'), el('span', {}, span(list.at(-1).breaksAt))]),
      el('div', { class: 'columns' }, [...[...years].map(([y, ms]) => el('section', {}, [el('h3', {}, String(y)), ...ms.map((m) => el('button', { type: 'button', class: 'entry', onclick: () => goTo(noon(m.breaksAt), m.repo) }, [el('b', {}, fmt(m.breaksAt, { day: 'numeric', month: 'short' })), el('span', {}, name(m)), el('i'), el('em', {}, figures(m.breaksAt))]))])),
        free && el('button', { type: 'button', class: 'advert', onclick: () => goTo(noon(free.breaksAt), free.repo) }, [el('small', {}, 'Bread, cakes, buns'), el('strong', {}, 'EARLY RISER'), el('span', {}, `Everything free from ${longDay(free.breaksAt)}`)])]),
      el('footer', {}, [`${s.rounds.length} projects watched. `, ...s.rounds.flatMap((r, i) => [i ? ', ' : '', el('a', { href: `https://github.com/${r.repo.split('/').slice(0, 2).join('/')}` }, r.repo), ` (${num(r.passed)} tests)`]), '.']));
  }
}
