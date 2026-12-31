/**
 * The sound of a telephone, made on the spot.
 *
 * Browsers stay silent until somebody touches the page, so nothing here starts
 * by itself. Voices go through a narrow band and a little hiss, because that is
 * what a long-distance call sounds like, and this one is very long-distance.
 */
let ctx, out, line, hiss;

/** Call from a press or a key, or it will stay silent. */
export function wake() {
  if (!ctx) {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    out = new GainNode(ctx, { gain: 0.85 }); out.connect(ctx.destination);
    const low = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 320, Q: 0.7 }), high = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 3300, Q: 0.6 });
    const nasal = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1700, gain: 5, Q: 0.8 }), even = new DynamicsCompressorNode(ctx, { threshold: -22, ratio: 5, attack: 0.004, release: 0.16 });
    line = new GainNode(ctx, { gain: 1.25 }); line.connect(low).connect(high).connect(nasal).connect(even).connect(out);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
    for (let i = 0, last = 0; i < d.length; i++) { last = last * 0.86 + (Math.random() * 2 - 1) * 0.14; d[i] = last; }
    const src = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
    hiss = new GainNode(ctx, { gain: 0 }); src.connect(hiss).connect(line); src.start();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

/** Everything that is heard, as a stream. The film is recorded from this. */
export function tap() { wake(); const t = new MediaStreamAudioDestinationNode(ctx); out.connect(t); return t.stream; }

/** The faint noise of an open line. */
export function lineOpen(open) { if (ctx) hiss.gain.setTargetAtTime(open ? 0.05 : 0, ctx.currentTime, 0.06); }

function tone(freqs, from, seconds, gain, type = 'sine') {
  const g = new GainNode(ctx, { gain: 0 }); g.connect(out);
  g.gain.setValueAtTime(0, from); g.gain.linearRampToValueAtTime(gain, from + 0.006); g.gain.setValueAtTime(gain, from + seconds - 0.008); g.gain.linearRampToValueAtTime(0, from + seconds);
  for (const frequency of freqs) { const o = new OscillatorNode(ctx, { type, frequency }); o.connect(g); o.start(from); o.stop(from + seconds + 0.02); }
  return g;
}
/** Repeats `play` every `seconds` until stopped. */
function repeat(seconds, play) {
  if (!ctx) return () => {};
  const on = []; let next = ctx.currentTime + 0.03;
  const more = () => { while (next < ctx.currentTime + 0.4) { on.push(...play(next)); next += seconds; } };
  more(); const timer = setInterval(more, 120);
  return () => { clearInterval(timer); for (const g of on) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.012); } };
}

const ROWS = [697, 770, 852, 941], COLUMNS = [1209, 1336, 1477], KEYS = '123456789*0#';
/** The two notes each key has always made. */
export function key(k) { const i = KEYS.indexOf(k); if (ctx && i >= 0) tone([ROWS[Math.floor(i / 3)], COLUMNS[i % 3]], ctx.currentTime + 0.002, 0.13, 0.11); }
/** What the caller hears while it rings at the other end. */
export const ringing = () => repeat(3, (t) => [tone([440, 480], t, 1.5, 0.05)]);
/** What the desk hears when somebody calls. */
export const bell = () => repeat(2.6, (t) => Array.from({ length: 22 }, (_, i) => tone([i % 2 ? 1320 : 1056], t + i * 0.05, 0.048, 0.05, 'triangle')));
export const busy = () => repeat(1, (t) => [tone([480, 620], t, 0.5, 0.045)]);
/** Three rising notes: this number will not be reached. */
export function sorry() { if (!ctx) return 1.1; const t = ctx.currentTime + 0.05; tone([914], t, 0.33, 0.09); tone([1371], t + 0.33, 0.33, 0.09); tone([1777], t + 0.66, 0.38, 0.09); return 1.15; }
/** The handset leaving its rest, or going back. */
export function clunk(down) { if (!ctx) return;
  for (const [at, f, g] of down ? [[0, 170, 0.5], [0.055, 240, 0.32]] : [[0, 260, 0.3], [0.04, 380, 0.16]]) {
    const t = ctx.currentTime + 0.004 + at, o = new OscillatorNode(ctx, { type: 'triangle', frequency: f }), v = new GainNode(ctx, { gain: 0 }); o.connect(v).connect(out);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.07); o.frequency.exponentialRampToValueAtTime(f / 2.4, t + 0.06); o.start(t); o.stop(t + 0.09);
  }
}

/** A note that is struck and dies away. */
function struck(frequency, from, seconds, gain, type = 'sine') {
  const o = new OscillatorNode(ctx, { type, frequency }), v = new GainNode(ctx, { gain: 0 }); o.connect(v).connect(out);
  v.gain.setValueAtTime(0, from); v.gain.linearRampToValueAtTime(gain, from + 0.003); v.gain.exponentialRampToValueAtTime(0.0004, from + seconds); o.start(from); o.stop(from + seconds + 0.02);
}
let lastTick = 0;
/** A day going by. Never faster than a clock could be wound. */
export function tick(strong = false) { if (!ctx || ctx.currentTime - lastTick < 0.045) return; lastTick = ctx.currentTime; struck(strong ? 1500 : 2100, ctx.currentTime + 0.002, 0.035, strong ? 0.075 : 0.035, 'triangle'); }
/** The bell on the shop's door, once for each customer. */
export function doorbell(customers = 1) { if (!ctx) return; for (let i = 0, t = ctx.currentTime + 0.02; i < customers; i++, t += 0.19 + (i * 37 % 11) / 60) for (const [f, g] of [[2093, 0.05], [2794, 0.035], [5250, 0.012]]) { struck(f, t, 0.55, g); struck(f * 1.003, t + 0.075, 0.6, g * 0.7); } }
/** The shutter coming down. */
export function shutter() { if (!ctx) return; const t = ctx.currentTime + 0.02; for (let i = 0; i < 15; i++) { struck(150 + (i * 53 % 7) * 21, t + i * 0.038, 0.06, 0.13, 'square'); struck(1900 + (i * 31 % 5) * 170, t + i * 0.038 + 0.008, 0.03, 0.03, 'square'); } struck(74, t + 0.6, 0.3, 0.5, 'triangle'); struck(111, t + 0.6, 0.2, 0.25, 'triangle'); }
/** A card machine saying no. */
export function declined() { if (!ctx) return; const t = ctx.currentTime + 0.05; tone([988], t, 0.11, 0.05, 'triangle'); tone([740], t + 0.16, 0.26, 0.05, 'triangle'); }

/** Plays one sentence down the line. `started` gives its length, `ended` settles when it is over or cut off. */
export async function speak(mp3) {
  if (!ctx) return undefined;
  // A browser may still refuse to make a sound. Then the words are only written down.
  if (ctx.state !== 'running') { await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]); if (ctx.state !== 'running') return undefined; }
  const buffer = await ctx.decodeAudioData(mp3), src = new AudioBufferSourceNode(ctx, { buffer }); src.connect(line);
  const ended = new Promise((done) => { src.onended = done; });
  src.start();
  return { seconds: buffer.duration, ended, stop: () => { try { src.stop(); } catch { /* already over */ } } };
}
