/**
 * The bakery across the street, drawn from what its own computer says.
 *
 * Prices, the sale board, the card machine and the shutter all follow the real
 * answer for that day. Only the weather is ours: snow in January, blossom in
 * April, and the same tree that shades the desk.
 */
import { season } from './light.js';

const dayOfYear = (t) => { const d = new Date(t); return (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5; };
const ramp = (x, a, b) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
export const money = (cents) => `$${(cents / 100).toFixed(2)}`;

const LOAF = {
  round: '<path d="M-33 0C-37-17-20-31 0-31S37-17 33 0Z" fill="#b96b2c"/><path d="M-30-3C-31-17-17-27 0-27S31-17 30-3Z" fill="#cf8640"/><path d="M-18-7q5-12 9-15M-4-6q4-13 7-17M11-7q3-9 6-12" stroke="#f8e0b2" stroke-width="3.4" fill="none" stroke-linecap="round"/>',
  long: '<g transform="rotate(-9)"><rect x="-39" y="-15" width="78" height="14" rx="7" fill="#c67a34"/><path d="M-25-12l9 7M-11-12l9 7M3-12l9 7M17-12l9 7" stroke="#f8dfae" stroke-width="3" stroke-linecap="round"/></g><g transform="translate(2 -11) rotate(-15)"><rect x="-36" y="-15" width="74" height="13" rx="6.5" fill="#d88f45"/><path d="M-23-12l8 6M-9-12l8 6M5-12l8 6M18-12l8 6" stroke="#fbe6bd" stroke-width="3" stroke-linecap="round"/></g>',
  tin: '<path d="M-30 0V-17C-34-31-18-33 0-33S34-31 30-17V0Z" fill="#7c4a22"/><path d="M-27-17C-30-28-16-30 0-30S30-28 27-17Z" fill="#955d2f"/><g fill="#f4dfb4"><circle cx="-16" cy="-24" r="1.7"/><circle cx="-6" cy="-27" r="1.7"/><circle cx="4" cy="-23" r="1.7"/><circle cx="14" cy="-26" r="1.7"/><circle cx="-11" cy="-19" r="1.7"/><circle cx="9" cy="-19" r="1.7"/><circle cx="20" cy="-20" r="1.7"/></g>',
  curl: '<path d="M-35 0C-35-9-29-13-24-12C-21-23-11-28 0-28S21-23 24-12C29-13 35-9 35 0C27-7 21-6 16-3C9-9-9-9-16-3C-21-6-27-7-35 0Z" fill="#dc9843"/><path d="M-22-12q2 6 6 8M-9-26q-4 10-1 18M9-26q4 10 1 18M22-12q-2 6-6 8" stroke="#ab6723" stroke-width="2.4" fill="none"/>',
  swirl: '<ellipse cy="-13" rx="29" ry="13.5" fill="#a9602a"/><ellipse cy="-17" rx="29" ry="14" fill="#cf8540"/><path d="M18-17c0 6-9 9-18 9s-18-4-18-9 8-9 17-9 13 4 13 8-6 6-12 6-8-3-8-6 4-4 7-4" fill="none" stroke="#7c421b" stroke-width="3.2" stroke-linecap="round"/><path d="M-22-23c9-7 32-9 43 0" stroke="#fff8ec" stroke-width="4" fill="none" stroke-linecap="round"/>',
  tall: '<path d="M-27 0V-15C-37-19-32-34-18-33H18C32-34 37-19 27-15V0Z" fill="#d79a4c"/><path d="M-22-2V-17C-31-20-27-29-17-29H17C27-29 31-20 22-17V-2Z" fill="#f6dba4"/>',
};
const COATS = ['#d8321f', '#f0b23a', '#2c7a69', '#7a56ab', '#e98aa8', '#2448ad', '#8a5a3a'], SKIN = ['#f1c6a4', '#8d5a3b', '#d9a47c', '#5d3a27', '#f3d0b5', '#b97f58', '#e8b48e'], HAIR = ['#3a261c', '#1f1613', '#b5562a', '#17120f', '#d9b35c', '#2b1b14', '#857a72'];
const person = (x, i) => `<g class="person" style="--i:${i}" transform="translate(${x} ${586 + (i % 3) * 4})"><path d="M-6 0V-26M7 0V-26" stroke="#2a2431" stroke-width="7" stroke-linecap="round"/><path d="M-17-20C-19-58-14-76 1-76S20-58 18-20C8-15-8-15-17-20Z" fill="${COATS[i]}"/><circle cx="1" cy="-88" r="12.5" fill="${SKIN[i]}"/><path d="M-12-88C-13-103 14-105 14-88C9-95-4-96-12-88Z" fill="${HAIR[i]}"/>${i % 2 ? '<path d="M13-46h15v23h-15z" fill="#f3e2c0"/><path d="M16-46q4-9 9 0" stroke="#a98d5c" stroke-width="2" fill="none"/>' : ''}</g>`;
const LEAVES = [[470, 66, 34], [508, 40, 38], [548, 74, 42], [436, 104, 30], [492, 104, 36], [534, 128, 40], [420, 142, 24], [462, 146, 28], [508, 164, 34], [552, 184, 34], [484, 196, 24], [530, 222, 28], [452, 40, 24], [562, 24, 34], [404, 118, 19], [560, 240, 24]];
const flakes = (n, make) => Array.from({ length: n }, (_, i) => make(((i * 137) % 560), i)).join('');

function drawing(id) {
  const stripes = Array.from({ length: 12 }, (_, i) => { const a = 52 + i * 38, b = 32 + i * 41.333; return `<path d="M${a} 250h38L${(b + 41.333).toFixed(1)} 305a20.67 17 0 0 1-41.33 0Z" fill="${i % 2 ? '#fff4e2' : '#d8321f'}"/>`; }).join('');
  const slats = Array.from({ length: 24 }, (_, i) => `<path d="M62 ${264 + i * 11}h436" stroke="#8e989b" stroke-width="2"/><path d="M62 ${266 + i * 11}h436" stroke="#d6dcdc" stroke-width="1.5"/>`).join('');
  const box = (x) => `<rect x="${x}" y="80" width="84" height="92" fill="#fff4e8"/><rect x="${x + 7}" y="87" width="70" height="78" fill="#a9c9d3"/><path d="M${x + 7} 87h24c0 30-6 54-24 66zM${x + 77} 87h-24c0 30 6 54 24 66z" fill="#fff" opacity=".82"/><path d="M${x + 42} 87v78M${x + 7} 124h70" stroke="#fff4e8" stroke-width="5"/><rect x="${x - 6}" y="170" width="96" height="11" fill="#b8553c"/><g class="flowers">${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${x + 4 + i * 15}" cy="166" r="9" fill="#4a9558"/><circle cx="${x + 4 + i * 15}" cy="161" r="4.6" fill="${['#ff8fa8', '#fff', '#f7c548'][i % 3]}"/>`).join('')}</g>`;
  return `<svg viewBox="0 0 560 620" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="${id}sky" x2="0" y2="1"><stop class="sky-top"/><stop offset=".72" class="sky-low"/></linearGradient>
    <linearGradient id="${id}in" x2="0" y2="1"><stop stop-color="#fff3cd"/><stop offset="1" stop-color="#ffcf82"/></linearGradient>
    <linearGradient id="${id}fold" x2="0" y2="1"><stop stop-color="#4a0f08" stop-opacity=".34"/><stop offset=".5" stop-color="#4a0f08" stop-opacity="0"/></linearGradient>
    <pattern id="${id}brick" width="30" height="16" patternUnits="userSpaceOnUse"><path d="M0 .5h30M0 8.5h30M7 0v8M22 8v8" stroke="#c67a64" stroke-width="1.1" opacity=".6"/></pattern>
    <clipPath id="${id}front"><rect x="56" y="256" width="448" height="262"/></clipPath>
  </defs>
  <rect width="560" height="620" fill="url(#${id}sky)"/>
  <g opacity=".75"><path d="M-10 520V120l30-26 30 26v400z" fill="#c9a08f"/><path d="M516 520V96h60v424z" fill="#b9988b"/></g>
  <rect x="40" y="46" width="480" height="474" fill="#e8a08a"/><rect x="40" y="46" width="480" height="150" fill="url(#${id}brick)"/>
  <rect x="30" y="36" width="500" height="17" fill="#f8dccb"/><rect x="40" y="53" width="480" height="5" fill="#b9705b" opacity=".5"/>
  ${box(122)}${box(300)}
  <rect x="48" y="198" width="464" height="322" fill="#1d3a8f"/><rect x="42" y="196" width="476" height="54" fill="#17307a"/><rect x="48" y="202" width="464" height="42" fill="none" stroke="#ffe3a8" stroke-width="1.5" opacity=".8"/>
  <text x="280" y="235" class="sign">EARLY RISER</text>
  <rect x="68" y="318" width="280" height="152" fill="#10245f"/><rect x="77" y="327" width="262" height="134" fill="url(#${id}in)"/>
  <g fill="#17307a"><path d="M142 306v20l-13 12h26l-13-12zM274 306v20l-13 12h26l-13-12z"/></g><g fill="#fff8dc"><circle cx="142" cy="340" r="4.5"/><circle cx="274" cy="340" r="4.5"/></g>
  <rect x="77" y="386" width="262" height="7" fill="#8c4f2b"/><rect x="77" y="452" width="262" height="9" fill="#8c4f2b"/>
  <g class="loaves"></g>
  <path d="M77 327h58L92 461H77zM168 327h26l-43 134h-26z" fill="#fff" opacity=".17"/>
  <rect x="68" y="478" width="280" height="40" fill="#17307a"/><path d="M80 486h122v23H80zM214 486h122v23H214z" fill="none" stroke="#3b5cc0" stroke-width="2"/>
  <rect x="362" y="318" width="128" height="200" fill="#17307a"/><rect x="371" y="327" width="110" height="191" fill="#2a50b8"/><rect x="383" y="339" width="86" height="112" fill="url(#${id}in)"/><path d="M383 339h34l-26 112h-8z" fill="#fff" opacity=".2"/><rect x="383" y="466" width="86" height="38" fill="none" stroke="#1d3a8f" stroke-width="3"/><circle cx="473" cy="458" r="4.5" fill="#ffd98a"/>
  <g class="open" transform="translate(426 356)"><path d="M-20 0L0-12 20 0" stroke="#4a3426" stroke-width="1.6" fill="none"/><rect x="-31" width="62" height="25" rx="2" fill="#fffaf0"/><text y="18.5" class="plate">OPEN</text></g>
  <g class="notice cards" transform="translate(426 420) rotate(-4)"><rect x="-41" y="-25" width="82" height="50" fill="#fffef8"/><text y="-5" class="hand">cash only!</text><text y="15" class="hand">sorry</text></g>
  <g class="notice orders" transform="translate(208 424) rotate(2)"><rect x="-68" y="-25" width="136" height="50" fill="#fffef8"/><text y="-4" class="hand">we can’t take</text><text y="17" class="hand">any orders</text></g>
  <g clip-path="url(#${id}front)"><g class="shutter"><rect x="56" y="256" width="448" height="262" fill="#b3bcbe"/>${slats}<rect x="56" y="506" width="448" height="12" fill="#7f898c"/><text x="280" y="424" class="stencil">500</text><text x="280" y="462" class="stencil small">INTERNAL SERVER ERROR</text></g></g>
  <rect x="40" y="306" width="480" height="24" fill="#0b1a4a" opacity=".28"/>${stripes}<path d="M52 250h456l20 55H32z" fill="url(#${id}fold)"/>
  <rect y="518" width="560" height="102" fill="#ddd3c5"/><path d="M0 548h560M0 584h560M70 518l-26 30M190 518l-16 30M310 518l-3 30M430 518l12 30M120 548l-26 36M260 548l-12 36M400 548l8 36M520 548l26 36" stroke="#c2b6a5" stroke-width="2"/><rect y="604" width="560" height="16" fill="#b5a897"/><rect x="354" y="515" width="144" height="9" fill="#f3e8da"/>
  <g class="lying" fill="#fff"><path d="M28 38c40-9 74 2 118-4s92-4 140 0 90-7 132-1 74-4 114 2v9H28z"/><path d="M42 196c50-7 92 2 150-3s98 3 156-1 92-4 170 2v5H42z"/><path d="M50 252c60-8 120 2 190-2s150-3 270 1l3 9H47z"/><path d="M0 530c80-14 150-4 230-8s180 6 330-4v22c-120 8-240-2-330 5S70 546 0 550z"/><path d="M0 620v-22c120-10 220 6 330-2s160-4 230 0v24z"/></g>
  <g class="board" transform="translate(118 598)"><path d="M-62 0L-54-120H54L62 0H53L50-10H-50L-53 0Z" fill="#8c5a34"/><path d="M-48-14L-46-111H46L48-14Z" fill="#23302b"/><text y="-84" class="chalk one"></text><text y="-62" class="chalk two"></text><text y="-32" class="chalk big count"></text></g>
  <g class="queue">${[208, 252, 294, 338, 380, 424, 466].map((x, i) => person(x, i)).join('')}</g>
  <g class="tree"><path d="M532 620C540 520 520 420 528 330C531 296 536 262 530 232" stroke="#5b4636" stroke-width="17" fill="none"/><path d="M529 330C500 290 470 236 446 128M531 262C548 206 556 150 552 60M520 306C506 250 500 160 506 56M480 226C460 206 436 168 414 128" stroke="#5b4636" stroke-width="7" fill="none" stroke-linecap="round"/>${LEAVES.map(([x, y, r], i) => `<circle class="${i % 2 ? 'leaf' : 'leaf two'}" cx="${x}" cy="${y}" r="${r}" style="transform-origin:${x}px ${y}px"/>`).join('')}${LEAVES.map(([x, y, r], i) => [0, 1, 2].map((j) => `<circle class="petal" cx="${x + Math.cos(i + j * 2.1) * r * .7}" cy="${y + Math.sin(i * 2 + j * 2.1) * r * .7}" r="${7 + (i + j) % 4}"/>`).join('')).join('')}</g>
  <g class="fall snow" fill="#fff">${flakes(26, (x, i) => `<circle cx="${x}" r="${2 + (i % 3)}" style="--t:${6 + (i % 5)}s;--d:${-(i * 0.83).toFixed(2)}s;--x:${(i % 7) * 7 - 20}px"/>`)}</g>
  <g class="fall petals" fill="#ffc2d2">${flakes(14, (x, i) => `<ellipse cx="${x}" rx="4.5" ry="3" style="--t:${7 + (i % 4)}s;--d:${-(i * 0.9).toFixed(2)}s;--x:${-40 - (i % 5) * 14}px"/>`)}</g>
  <g class="fall leaves" fill="#d9772b">${flakes(14, (x, i) => `<ellipse cx="${x}" rx="6" ry="3.6" style="--t:${6 + (i % 4)}s;--d:${-(i * 0.8).toFixed(2)}s;--x:${-50 - (i % 5) * 18}px"/>`)}</g>
</svg>`;
}

let count = 0;
export class Shopfront {
  #tags = []; #prices = '';
  constructor(root) {
    this.root = root; root.classList.add('street'); root.innerHTML = drawing(`s${++count}-`);
    this.loaves = root.querySelector('.loaves'); this.count = root.querySelector('.count'); this.board = [root.querySelector('.one'), root.querySelector('.two')]; this.stock(Object.keys(LOAF).map((shape) => ({ name: shape, shape, cents: undefined })));
  }

  /** Puts the bread on the shelves. The words and numbers go in as text, never as markup. */
  stock(loaves) {
    const NS = 'http://www.w3.org/2000/svg'; this.loaves.replaceChildren(); this.#tags = [];
    loaves.slice(0, 6).forEach((l, i) => {
      const x = 121 + (i % 3) * 87, y = i < 3 ? 387 : 453, bread = document.createElementNS(NS, 'g'), tag = document.createElementNS(NS, 'g'), text = document.createElementNS(NS, 'text'), card = document.createElementNS(NS, 'rect');
      bread.setAttribute('transform', `translate(${x} ${y})`); bread.innerHTML = LOAF[l.shape] ?? LOAF.round;
      tag.setAttribute('transform', `translate(${x} ${y + 3})`); tag.setAttribute('class', 'tag');
      for (const [k, v] of Object.entries({ x: -24, width: 48, height: 18, rx: 2, fill: '#fffef9' })) card.setAttribute(k, v);
      text.setAttribute('y', 13.5); tag.append(card, text); this.loaves.append(bread, tag); this.#tags.push({ tag, text });
    });
  }

  show(view) {
    const r = this.root.classList, shut = view.error !== undefined; r.toggle('shut', shut);
    if (shut) { for (const c of ['free', 'no-cards', 'no-orders', 'late']) r.remove(c); this.count.textContent = this.board[0].textContent = this.board[1].textContent = ''; return; }
    const prices = JSON.stringify(view.loaves);
    if (prices !== this.#prices) {
      const first = !this.#prices; this.#prices = prices; if (view.loaves.length !== this.#tags.length || first) this.stock(view.loaves);
      view.loaves.slice(0, 6).forEach((l, i) => { const t = this.#tags[i], next = money(l.cents); if (t.text.textContent !== next) { t.text.textContent = next; if (!first) { t.text.classList.remove('turn'); void t.text.getBoundingClientRect(); t.text.classList.add('turn'); } } });
    }
    const days = view.saleDaysLeft; this.board[0].textContent = days === null ? 'Fresh bread' : 'New Year sale'; this.board[1].textContent = days === null ? 'every' : days === 0 ? 'ends' : 'ends in';
    this.count.textContent = days === null ? 'morning' : days === 0 ? 'tonight' : `${String(days).replace('-', '−')} day${Math.abs(days) === 1 ? '' : 's'}`;
    r.toggle('late', days !== null && days < 0); r.toggle('free', view.loaves.every((l) => l.cents === 0)); r.toggle('no-cards', !view.cards.ok); r.toggle('no-orders', !view.orders.ok);
  }

  weather(t) {
    const d = dayOfYear(t), { leaf, autumn } = season(t), snow = Math.max(1 - ramp(d, 40, 64), ramp(d, 338, 352)), blossom = ramp(d, 74, 89) * (1 - ramp(d, 116, 138)), s = this.root.style;
    const top = mix(mix('#86c9ef', '#b4cdd8', snow), '#cdb6a6', autumn * 0.7), low = mix(mix('#fdf2d6', '#eef1ec', snow), '#fbe2c0', autumn * 0.7);
    for (const [k, v] of Object.entries({ '--leaf': leaf.toFixed(3), '--autumn': `${Math.round(autumn * 100)}%`, '--snow': snow.toFixed(3), '--blossom': blossom.toFixed(3), '--sky-top': top, '--sky-low': low, '--falling-leaves': (autumn * leaf > 0.02 ? 1 : autumn * 0.6).toFixed(2) })) s.setProperty(k, v);
  }
}
