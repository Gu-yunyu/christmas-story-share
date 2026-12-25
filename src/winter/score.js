export const clamp = x => Math.max(0, Math.min(1, x));
export const mix = (x, y, p) => x + (y - x) * p;
export const range = (a, b, x) => clamp((x - a) / (b - a));
export function smooth(a, b, x) {
  const p = range(a,b,x);
  return p * p * (3 - 2 * p);
}

// Measured on the local 44.1 kHz file. 200 Hz spectral flux peaks at
// 0.805, 1.720, 2.630 … and repeats at 132 bpm, with a half-time accent.
export const beat = 60 / 132;
export const bar = number => .814 + 4 * beat * number;
export const cues = {
  release: bar(1), tree: bar(8), orbit: bar(16), glass: bar(24),
  album: bar(32), full: bar(62), scatter: bar(64), points: bar(68),
  awake: bar(72), breathe: bar(73), detach: bar(74), fall: bar(75),
  return: bar(76), horizon: bar(77), weave: bar(78), fuse: bar(79),
  crown: bar(80), lit: bar(81), end: bar(96) + 3.5,
};

export function pulseAt(time) {
  const n = (time - bar(0)) / beat + 1e-9;
  if (n < 0) return 0;
  return Math.exp(-6 * (n % 1)) * (Math.floor(n) % 2 === 0 ? 1 : .42);
}

// Quantize each new photograph to a beat, including non-default album sizes.
export function albumAt(count, t) {
  if (!count) return 0;
  const start = cues.album;
  const steps = 120 * Math.max(1, Math.ceil(count / 120));
  const slot = (cues.full - start) / steps;
  const n = Math.round(count * range(start, cues.full, t));
  const at = i => start + slot * Math.round(i * steps / count);
  const i = t < at(n) ? n - 1 : n;
  if (i < 0) return 0;
  if (i >= count) return count;
  return i + range(at(i),at(i+1),t);
}

export function score(t, count) {
  const c = cues;
  const relight = t<c.scatter ? 1 : range(c.crown,c.lit,t);
  const glow = smooth(.53, .94, relight);
  const growth = range(c.release,c.tree,t);
  return {
    t, growth, relight,
    light: growth * (t<c.scatter ? 1 : .038+.962*glow),
    cometPower: .68*smooth(c.horizon-.95,c.weave,t)*(1-smooth(c.crown,c.crown+.46,t)),
    aurora: smooth(c.crown-.12,c.crown+.98,t) * (1-.78*smooth(c.lit,c.lit+4,t)),
    wave: t<c.tree ? range(c.release,c.release+4,t)
      : t<c.crown ? range(c.tree,c.tree+4,t) : range(c.crown,c.crown+5,t),
    single: range(c.glass,c.album,t),
    montage: albumAt(count,t),
    gather: range(c.scatter,c.points,t),
    memory: smooth(c.glass-.57,c.glass+.23,t) * (1-smooth(c.points,c.points+.32,t)),
    dim: smooth(c.scatter+1, c.points-1,t) * (1-smooth(c.points-.17,c.points+1.36,t)),
    wake: range(c.awake,c.breathe,t),
    meet: smooth(c.fuse,c.crown,t),
    text: smooth(c.crown+.6,c.crown+3,t),
    flash: Math.max(...[c.release,c.tree,c.glass,c.crown].map((x,i) =>
      Math.exp(-Math.abs(t-x)*(t<x ? 6 : 2.7)) * [.68,.35,.94,.23][i])),
  };
}

