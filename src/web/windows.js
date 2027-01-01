/** Two windows onto the same street. The left one looks out on today, and the right one on any day you drag it to. */
import { DAY, calm, el, fmt, num } from './parts.js';
import { Shopfront } from './shopfront.js';
import * as sound from './sound.js';

const END = Date.UTC(2039, 11, 31, 12);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const noon = (t) => Math.floor(t / DAY) * DAY + DAY / 2;

/** What is wrong with the shop, and what its computer had to say about it. */
export function troubles(view) {
  if (view.error !== undefined) return [['The shop didn’t open.', view.error]];
  const out = [], silent = 'The computer didn’t complain.';
  if (!view.orders.ok) out.push(['It can’t write down orders.', view.orders.error]);
  if (view.loaves.length !== 6) out.push(['Some products are missing.', silent]);
  else if (view.loaves.every((l) => l.cents === 0)) out.push(['Everything is free.', silent]);
  else if (view.loaves.some((l) => l.cents <= 0)) out.push(['Some prices are missing.', silent]);
  if (!view.cards.ok) out.push(['The card machine has stopped.', view.cards.error.replace(/^.*?(?=x509|tls)/, '')]);
  if (view.saleDaysLeft !== null && view.saleDaysLeft < 0) out.push([`The sale ends in ${num(view.saleDaysLeft).replace('-', '−')} days.`, silent]);
  return out;
}

/** What can be heard from the street. */
const heard = (view) => (view.error !== undefined ? 'shutter' : view.loaves.every((l) => l.cents === 0) ? (view.cards.ok ? 'free' : 'free, no cards') : view.cards.ok ? 'open' : 'no cards');
const play = { shutter: sound.shutter, open: () => sound.doorbell(), free: () => sound.doorbell(4), 'free, no cards': () => { sound.doorbell(2); sound.declined(); }, 'no cards': sound.declined };

export class Windows {
  #wanted; #busy = 0; #turn = 0; #mended = false; #timer;
  /** `ask(day, { mended, fresh })` fetches one look through the window. `moved(t)` hears about every new date. */
  constructor(root, { now, ask, moved, canMend }) {
    this.root = root; this.now = now; this.ask = ask; this.moved = moved; this.start = noon(now()); this.reach = Math.log1p((END - this.start) / DAY / 7);
    this.today = new Shopfront(root.querySelector('.today .street')); this.then = new Shopfront(root.querySelector('.then .street'));
    this.slide = root.querySelector('.sill input'); this.out = root.querySelector('.then .found'); this.when = root.querySelector('.then .day'); this.proof = root.querySelector('.proof');
    root.querySelector('.today .day').textContent = fmt(now(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    this.slide.addEventListener('pointerdown', () => sound.wake()); this.slide.addEventListener('keydown', () => sound.wake());
    this.slide.addEventListener('input', () => this.go(this.dayAt(this.slide.value / 1000)));
    this.slide.addEventListener('change', () => this.#look(true));
    root.querySelector('.ticks').append(...[['today', this.start], ['1 month', this.start + 30 * DAY], ['1 year', this.start + 365 * DAY], ['2030', Date.UTC(2030, 0, 1)], ['2038', Date.UTC(2038, 0, 19)]].map(([name, t]) => el('span', { style: `left:${(this.place(t) * 100).toFixed(2)}%` }, name)));
    const y = new Date(now()).getUTCFullYear(), leap = [0, 1, 2, 3, 4].map((i) => y + i).find((v) => v % 4 === 0 && Date.UTC(v, 1, 29, 12) > now()), days = [Date.UTC(2027, 3, 1, 12), Date.UTC(2027, 5, 15, 12), Date.UTC(leap, 1, 29, 12), Date.UTC(2038, 0, 19, 12)].filter((t) => t > now());
    root.querySelector('.try').append(...days.map((t) => el('button', { type: 'button', onclick: () => { sound.wake(); this.glide(t); } }, fmt(t, { day: 'numeric', month: 'long', year: 'numeric' }))));
    const mend = root.querySelector('.mend'); mend.hidden = !canMend; mend.querySelector('input').addEventListener('change', (e) => { sound.wake(); this.#mended = e.target.checked; root.classList.toggle('mended', this.#mended); this.#look(true); });
    this.today.weather(now()); this.day = this.start; this.go(this.start + 7 * DAY, { quiet: true });
    ask('today', {}).then(({ view }) => { this.today.show(view); root.querySelector('.today .found').replaceChildren(el('li', { class: 'fine' }, troubles(view).length ? troubles(view)[0][0] : 'All visible checks passed.')); }).catch(() => {});
  }

  place(t) { return Math.log1p(Math.max(0, t - this.start) / DAY / 7) / this.reach; }
  dayAt(x) { return noon(this.start + Math.expm1(x * this.reach) * 7 * DAY + DAY / 2); }

  go(t, { quiet = false } = {}) {
    if (t === this.day) return;
    if (!quiet) sound.tick(new Date(t).getUTCMonth() !== new Date(this.day).getUTCMonth());
    this.day = t; this.slide.value = Math.round(this.place(t) * 1000); this.slide.setAttribute('aria-valuetext', fmt(t, { dateStyle: 'full' }));
    this.when.textContent = fmt(t, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); this.then.weather(t);
    if (!quiet) this.moved?.(t);
    this.#look(false);
  }

  /** Runs through the days on the way, so the seasons go by. */
  glide(t) {
    cancelAnimationFrame(this.#timer); const a = this.place(this.day), b = this.place(t), t0 = performance.now(), ms = calm.matches ? 1 : 1500;
    const step = (n) => { const k = Math.min(1, (n - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; if (k < 1) { this.go(this.dayAt(a + (b - a) * e)); this.#timer = requestAnimationFrame(step); } else { this.go(t); this.#look(true); } };
    this.#timer = requestAnimationFrame(step);
  }

  /** Never more than three questions in the air, and an old answer never replaces a newer one. */
  async #look(fresh) {
    if (this.#busy >= (fresh ? 6 : 3)) { this.#wanted = { fresh }; return; }
    this.#busy++; const turn = ++this.#turn, day = this.day;
    try {
      const got = await this.ask(iso(day), { mended: this.#mended, fresh });
      if (turn === this.#turn && day === this.day) { this.#show(got, day); }
    } catch (e) { if (turn === this.#turn) this.proof.textContent = e.message; }
    this.#busy--; if (this.#wanted) { const w = this.#wanted; this.#wanted = undefined; this.#look(w.fresh); }
  }

  #show({ view, ms }, day) {
    const street = heard(view); if (this.street && street !== this.street) play[street](); this.street = street;
    this.then.show(view); const wrong = troubles(view), text = JSON.stringify([this.#mended, wrong]);
    if (text !== this.said) { this.said = text; this.out.replaceChildren(...(wrong.length ? wrong.map(([what, said]) => el('li', {}, [what, el('code', {}, said)])) : [el('li', { class: 'fine' }, this.#mended ? 'All visible checks passed on the repaired version.' : 'All visible checks passed.')])); }
    const clock = new Date(view.now); if (Math.abs(clock - day) < DAY) this.proof.textContent = `Its own clock said ${view.now.slice(0, 19).replace('T', ' ')} UTC.${ms ? ` It answered in ${ms} ms.` : ''}`;
  }
}
