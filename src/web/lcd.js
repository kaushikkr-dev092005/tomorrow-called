/** A telephone's little screen: two lines of sixteen letters, five dots by seven. */
const FONT = '0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649562050 0008070300 001c224100 0041221c00 2a1c7f1c2a 08083e0808 0080703000 0808080808 0000606000 2010080402 3e5149453e 00427f4000 7249494946 2141494d33 1814127f10 2745454539 3c4a494931 4121110907 3649494936 464949291e 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3e415d594e 7c1211127c 7f49494936 3e41414122 7f4141413e 7f49494941 7f09090901 3e41415173 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f021c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946 2649494932 03017f0103 3f4040403f 1f2040201f 3f4038403f 6314081463 0304780403 6159494d43'.split(' ').map((h) => h.match(/../g).map((b) => parseInt(b, 16)));
const COLS = 16, W = COLS * 6 - 1, H = 17;

export class Lcd {
  #canvas; #aloud; #now = '';
  constructor(canvas, aloud) { this.#canvas = canvas; this.#aloud = aloud; addEventListener('resize', () => this.#draw()); }

  /** `quiet` is for changes nobody needs read out, such as a running clock. */
  show(top, bottom = '', { quiet = false } = {}) {
    const text = `${top}\n${bottom}`; if (text === this.#now) return;
    this.#now = text; this.#draw(); if (!quiet) this.#aloud.textContent = `${top}. ${bottom}`;
  }

  #draw() {
    const c = this.#canvas, box = c.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1); if (!box.width) return;
    const dot = Math.max(1, Math.floor((box.width * dpr) / (W + 6))), g = c.getContext('2d');
    c.width = Math.round(box.width * dpr); c.height = Math.round(box.height * dpr);
    const x0 = Math.round((c.width - W * dot) / 2), y0 = Math.round((c.height - H * dot) / 2), lit = dot > 2 ? dot - Math.max(1, Math.round(dot * 0.14)) : dot;
    this.#now.split('\n').forEach((line, row) => [...line.toUpperCase().padEnd(COLS).slice(0, COLS)].forEach((ch, i) => (FONT[ch.charCodeAt(0) - 32] ?? FONT[0]).forEach((bits, x) => {
      // The dots that are off only show where there is room between them. Any smaller and they blur into boxes.
      for (let y = 0; y < 7; y++) { const on = bits >> y & 1; if (!on && dot < 4) continue; g.fillStyle = on ? '#141d14' : '#1d2a1e0d'; g.fillRect(x0 + (i * 6 + x) * dot, y0 + (row * 10 + y) * dot, lit, lit); }
    })));
  }
}
