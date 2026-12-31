/** The curly cord. It hangs between the handset and the telephone, stretches, and swings a little afterwards. */
const COILS = 23, STEPS = 15;

export class Cord {
  #paths; #ends; #sag = { x: 0, y: 0, vx: 0, vy: 0 }; #running = false; #last = 0;
  /** `ends` gives both ends, in the drawing's own units, whenever it is asked. */
  constructor(paths, ends) { this.#paths = paths; this.#ends = ends; this.draw(); }

  /** Gives it a push, and keeps drawing until it hangs still. */
  stir(vx = 0, vy = 0) { this.#sag.vx += vx; this.#sag.vy += vy; if (this.#running) return; this.#running = true; this.#last = performance.now(); requestAnimationFrame(this.#step); }

  #step = (t) => {
    const dt = Math.min(0.034, (t - this.#last) / 1000), s = this.#sag; this.#last = t;
    for (const [p, v] of [['x', 'vx'], ['y', 'vy']]) { s[v] += (-s[p] * 170 - s[v] * 7) * dt; s[p] += s[v] * dt; }
    this.draw();
    const { moving } = this.#ends();
    if (moving || Math.abs(s.x) + Math.abs(s.y) > 0.15 || Math.abs(s.vx) + Math.abs(s.vy) > 1.5) requestAnimationFrame(this.#step); else this.#running = false;
  };

  draw() {
    const { a, b } = this.#ends(), s = this.#sag, far = Math.hypot(b.x - a.x, b.y - a.y), slack = Math.max(16, 96 - far * 0.13);
    const c1 = { x: a.x - slack + s.x, y: a.y + far * 0.3 + s.y }, c2 = { x: b.x - slack * 0.9 + s.x, y: b.y - far * 0.22 + s.y }, r = Math.max(5.6, 9.4 - far * 0.006), pts = [];
    for (let i = 0; i <= COILS * STEPS; i++) {
      const t = i / (COILS * STEPS), u = 1 - t, x = u ** 3 * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * b.x, y = u ** 3 * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * b.y;
      let dx = 3 * u * u * (c1.x - a.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (b.x - c2.x), dy = 3 * u * u * (c1.y - a.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (b.y - c2.y);
      const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
      const th = t * COILS * Math.PI * 2, ease = Math.min(1, t * 9, (1 - t) * 9), k = r * ease;
      pts.push(`${(x + k * (Math.cos(th) * -dy + Math.sin(th) * dx * 0.92)).toFixed(1)} ${(y + k * (Math.cos(th) * dx + Math.sin(th) * dy * 0.92)).toFixed(1)}`);
    }
    const d = `M${pts.join('L')}`; for (const p of this.#paths) p.setAttribute('d', d);
  }
}
