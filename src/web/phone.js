/** The telephone on the desk. It rings, it can be answered, and every date is a number you can dial. */
import * as sound from './sound.js';
import { Cord } from './cord.js';
import { Lcd } from './lcd.js';
import { calm, DAY, fmt } from './parts.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (t) => fmt(t, { day: 'numeric', month: 'short', year: 'numeric' }).replace('Sept', 'Sep');

/** People dial a date in the order they write one, so ask their browser which that is. */
export const ORDER = (() => {
  const parts = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(0).map((p) => p.type).filter((t) => ['day', 'month', 'year'].includes(t));
  return parts.length === 3 ? parts : ['day', 'month', 'year'];
})();
/** The figures to dial for a day, in the order this telephone will read them. */
export const figures = (t, order = ORDER) => { const [year, month, day] = new Date(t).toISOString().slice(0, 10).split('-'), p = { year, month, day }; return order.map((k) => p[k]).join(' '); };
const SIZE = { day: 2, month: 2, year: 4 }, BLANK = { day: 'DD', month: 'MM', year: 'YYYY' };

/** Reads what has been dialled. Four figures are enough: the year is then the next one that fits. */
export function read(digits, now) {
  let at = 0; const got = {};
  const order = digits.length === 4 ? ORDER.filter((p) => p !== 'year') : ORDER;
  for (const p of order) { got[p] = +digits.slice(at, at + SIZE[p]); at += SIZE[p]; }
  const make = (y) => { const t = Date.UTC(y, got.month - 1, got.day, 12), d = new Date(t); return y >= 100 && d.getUTCMonth() === got.month - 1 && d.getUTCDate() === got.day ? t : undefined; };
  if (got.year !== undefined) return make(got.year);
  const y = new Date(now).getUTCFullYear();
  for (let i = 0; i < 9; i++) { const t = make(y + i); if (t !== undefined && t >= now - DAY / 2) return t; }
  return undefined;
}

export class Phone {
  /** `on.call(day)`, `on.answer()`, `on.operator()` and `on.hangUp()` say what happens. This only knows how to be a telephone. */
  constructor(root, on, now) {
    this.root = root; this.on = on; this.now = now; this.digits = ''; this.state = 'idle'; this.stops = new Set();
    this.lcd = new Lcd(root.querySelector('.screen canvas'), root.querySelector('.screen .aloud'));
    this.handset = root.querySelector('.handset'); this.note = root.querySelector('.beside');
    this.cord = new Cord(root.querySelectorAll('.cord path'), () => this.#ends());
    this.handset.addEventListener('click', () => this.#lift());
    this.handset.addEventListener('transitionrun', () => this.cord.stir());
    for (const k of root.querySelectorAll('.key')) k.addEventListener('pointerdown', (e) => { if (e.button === 0) { k.dataset.by = 'pointer'; this.press(k.dataset.key); } });
    for (const k of root.querySelectorAll('.key')) k.addEventListener('click', () => { if (k.dataset.by) { delete k.dataset.by; return; } this.press(k.dataset.key); });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input:not([type=range]), textarea, select')) return;
      const k = e.key === 'Backspace' ? 'back' : e.key === 'Enter' && this.digits && !e.target.closest?.('button, a, summary') ? '#' : /^[0-9*#]$/.test(e.key) ? e.key : ''; if (!k) return;
      e.preventDefault(); this.press(k);
    });
  }

  #ends() {
    const svg = this.root.querySelector('.cord'), m = svg.getScreenCTM(), h = this.handset.querySelector('.mouth'), b = this.root.querySelector('.socket');
    if (!m || !h) return { a: { x: 30, y: 110 }, b: { x: 30, y: 420 }, moving: false };
    const inv = m.inverse(), mid = (el) => { const r = el.getBoundingClientRect(); return new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(inv); };
    return { a: mid(h), b: mid(b), moving: this.handset.getAnimations().some((x) => x.playState === 'running') };
  }

  set(state) { this.state = state; this.root.dataset.state = state; this.handset.setAttribute('aria-label', state === 'ringing' ? 'Answer the telephone' : state === 'missed' ? 'Hear the message' : ['talking', 'calling'].includes(state) ? 'Hang up' : 'Pick up'); }
  /** A word in chalk beside the telephone, for anyone who hasn't used one. */
  hint(text) { this.note.textContent = text; this.note.hidden = !text; }
  quiet() { for (const stop of this.stops) stop(); this.stops.clear(); }
  keep(stop) { this.stops.add(stop); return stop; }

  ring(title, from) {
    this.set('ringing'); this.lcd.show(title, from); this.hint('pick up!'); this.keep(sound.bell());
    if (!calm.matches) { const jolt = setInterval(() => this.cord.stir(38, 24), 2600); this.keep(() => clearInterval(jolt)); }
  }

  #lift() {
    sound.wake();
    if (this.state === 'ringing' || this.state === 'missed') { this.quiet(); this.on.answer(); return; }
    if (this.state === 'talking' || this.state === 'calling') { this.down(); this.on.hangUp(); return; }
    this.ready();
  }
  up() { this.root.classList.add('up'); sound.clunk(false); sound.lineOpen(true); this.cord.stir(60, -90); }
  down() { this.quiet(); this.root.classList.remove('up'); sound.lineOpen(false); setTimeout(() => { sound.clunk(true); this.cord.stir(-46, 60); }, calm.matches ? 0 : 260); this.ready(); }

  ready() { this.digits = ''; this.set('idle'); this.#entry(); }
  #entry() {
    let at = 0; const shown = ORDER.map((p) => { const t = [...BLANK[p]].map((c, i) => this.digits[at + i] ?? c).join(''); at += SIZE[p]; return t; }).join(' ');
    this.lcd.show(this.digits ? 'DATE' : 'DIAL A DATE', shown);
  }

  press(k) {
    sound.wake();
    const button = this.root.querySelector(`.key[data-key="${k === 'back' ? '*' : k}"]`); button?.classList.add('down'); setTimeout(() => button?.classList.remove('down'), 120);
    if (k !== 'back') sound.key(k);
    if (this.state === 'calling' || this.state === 'talking') return;
    if (this.state === 'ringing' || this.state === 'missed') { this.quiet(); this.ready(); }
    clearTimeout(this.waiting);
    if (k === '*') { this.ready(); return; }
    if (k === 'back') this.digits = this.digits.slice(0, -1);
    else if (k === '#') { if (this.digits === '0') this.on.operator(); else if (this.digits.length === 4 || this.digits.length === 8) this.#go(); return; }
    else if (this.digits.length < 8) this.digits += k;
    this.set('dialling'); this.#entry();
    // A nought and then a pause has always meant the operator.
    if (this.digits === '0') this.waiting = setTimeout(() => this.on.operator(), 1900);
    if (this.digits.length === 8) this.waiting = setTimeout(() => this.#go(), 420);
  }
  #go() { const t = read(this.digits, this.now()); this.digits = ''; this.on.call(t); }

  /** Dials a date by itself, the way a speed-dial button does. */
  async dial(t, repo) {
    if (this.state === 'calling' || this.state === 'talking') { this.down(); this.on.hangUp(); }
    if (this.autoDial) return;
    this.autoDial = true;
    sound.wake(); this.quiet(); clearTimeout(this.waiting); this.ready(); this.set('dialling');
    const d = new Date(t), parts = { day: String(d.getUTCDate()).padStart(2, '0'), month: String(d.getUTCMonth() + 1).padStart(2, '0'), year: String(d.getUTCFullYear()) };
    for (const c of ORDER.map((p) => parts[p]).join('')) { this.press(c); clearTimeout(this.waiting); await wait(calm.matches ? 0 : 92); }
    await wait(140); this.autoDial = false; this.digits = ''; this.on.call(t, repo);
  }

  calling(t) { this.set('calling'); this.hint(''); this.up(); this.lcd.show('CALLING', short(t)); return this.keep(sound.ringing()); }
  talking(top) {
    this.quiet(); this.set('talking'); const t0 = performance.now(), tick = () => { const s = Math.floor((performance.now() - t0) / 1000); this.lcd.show(top, `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, { quiet: s > 0 }); };
    tick(); const timer = setInterval(tick, 500); this.keep(() => clearInterval(timer));
  }
}
export { short };
