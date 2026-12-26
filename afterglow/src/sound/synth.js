import { createRandom } from '../sim/random.js';

const TAU = Math.PI * 2;
const SEAM = 0.25;

const fade = (t, k) => Math.exp(-t * k);
const ring = (t, hz, k) => Math.sin(TAU * hz * t) * Math.exp(-t * k);
const bell = (t, middle, k) => Math.exp(-((t - middle) ** 2) * k);
const after = (t, start, work) => (t < start ? 0 : work(t - start));

function crack(t, { noise, low }) {
  return noise() * fade(t, 190) * 0.8 + low(0, noise(), 5200) * fade(t, 60);
}

const BIRDS = [[0.9, 1, 3, 3300], [2.6, 0.5, 2, 4100], [5.2, 0.8, 4, 3000], [6.1, 0.35, 2, 4400], [8.8, 0.9, 2, 3600], [10.3, 0.45, 3, 3900]];
const CHIRP = { long: 0.07, apart: 0.13, rise: 900 };

function birds(t) {
  let sum = 0;
  for (const [at, loud, count, hz] of BIRDS) {
    const since = t - at;
    if (since < 0 || since >= count * CHIRP.apart) continue;
    const own = since % CHIRP.apart;
    if (own < CHIRP.long) sum += loud * Math.sin(TAU * (hz * own + (CHIRP.rise * own * own) / (2 * CHIRP.long))) * Math.sin((Math.PI * own) / CHIRP.long) ** 2;
  }
  return sum;
}

const clack = (t, { noise, low }) => after(t, 0, (s) => low(2, noise(), 900) * fade(s, 55)) + after(t, 0.09, (s) => low(3, noise(), 700) * fade(s, 55)) * 0.7;

const knockOfGun = (t, amount, noise) => after(t, 0, (s) => amount * (noise * fade(s, 120) + ring(s, 1650, 45) * 0.5 + ring(s, 2630, 60) * 0.3 + ring(s, 190, 40) * 0.6));

const click = (t, noise) => noise * fade(t, 700) + ring(t, 3100, 120) * 0.6 + ring(t, 4700, 160) * 0.35;

// Loose pages: a few short grains of hiss, each at its own strength.
const GRAINS = [[0.03, 1], [0.1, 0.6], [0.17, 0.8], [0.27, 0.45], [0.36, 0.35], [0.45, 0.2]];
const grains = (t) => GRAINS.reduce((sum, [at, loud]) => sum + loud * bell(t, at, 2200), 0);

export const SOUNDS = {
  shot: [0.36, (t, k) => crack(t, k) + k.sweep(55 + 190 * fade(t, 30)) * fade(t, 24) * 0.9, { echoes: [[0.072, 0.26], [0.13, 0.13]] }],
  theirShot: [0.4, (t, k) => k.low(1, crack(t, k), 2300) * 1.4 + k.sweep(45 + 150 * fade(t, 26)) * fade(t, 20) * 0.8, { echoes: [[0.085, 0.3], [0.15, 0.15]] }],
  shatter: [0.3, (t, { noise, low }) => noise() * fade(t, 110) + (low(0, noise(), 2600) - low(1, noise(), 700)) * fade(t, 24) * 0.9
    + ring(t, 880, 55) * 0.35 + ring(t, 1730, 65) * 0.25 + ring(t, 135, 30) * 0.5],
  wood: [0.14, (t, { noise, low }) => ring(t, 520, 48) + ring(t, 1435, 85) * 0.45 + low(0, noise(), 2400) * fade(t, 260)],
  china: [0.16, (t, { noise }) => ring(t, 2350, 42) * 0.6 + ring(t, 3710, 55) * 0.4 + ring(t, 5200, 90) * 0.25 + noise() * fade(t, 500) * 0.6],
  glass: [0.12, (t, { noise }) => ring(t, 4300, 48) + ring(t, 6100, 65) * 0.6 + noise() * fade(t, 700) * 0.7],
  wall: [0.25, (t, { noise, low }) => low(0, noise(), 3400) * fade(t, 34) + ring(t, 170, 22) * 0.5],
  throw: [0.32, (t, { noise, low }) => (low(0, noise(), 2600) - low(1, noise(), 600)) * (0.55 - 0.45 * Math.cos(TAU * 16 * t)) * Math.sin((Math.PI * t) / 0.32) ** 2],
  take: [0.1, (t, { noise }) => click(t, noise()) * 0.6 + after(t, 0.032, (s) => click(s, noise()))],
  land: [0.42, (t, { noise }) => {
    const hiss = noise();
    return knockOfGun(t, 1, hiss) + knockOfGun(t - 0.12, 0.55, hiss) + knockOfGun(t - 0.2, 0.3, hiss);
  }],
  clank: [0.16, (t, { noise }) => knockOfGun(t, 1, noise())],
  pass: [0.3, (t, { noise, low }) => low(0, noise(), 300 + 4200 * bell(t, 0.11, 300)) * bell(t, 0.12, 220)],
  ready: [0.05, (t, { noise }) => ring(t, 2600, 130) + noise() * fade(t, 900) * 0.3],
  doors: [0.9, (t, { noise, low }) => {
    const hiss = (noise() - low(0, noise(), 2400)) * Math.min(1, t * 40) * fade(t, 4.5) * 0.5;
    const slide = low(1, noise(), 280) * (t < 0.55 ? 0.8 : 0);
    return hiss + slide + after(t, 0.56, (s) => ring(s, 92, 24) + low(2, noise(), 600) * fade(s, 45));
  }],
  hit: [1.4, (t, { sweep, noise, low }) => sweep(38 + 180 * fade(t, 8)) * fade(t, 2.8) + low(0, noise(), 700) * fade(t, 10) * 0.8],
  roll: [2.4, (t, k) => k.low(1, k.low(0, k.noise(), 150), 150) * 3.5 + clack(t % 1.2, k) * 0.45, { loop: true }],
  brake: [1.6, (t, { noise, low }) => (Math.sin(TAU * 2140 * t) * (0.7 + 0.3 * Math.sin(TAU * 2.5 * t)) + Math.sin(TAU * 2215 * t) * 0.6
    + Math.sin(TAU * 3270 * t) * 0.25 * (0.6 + 0.4 * Math.sin(TAU * 3.75 * t))) * 0.5 + (noise() - low(0, noise(), 1800)) * 0.25, { loop: true }],
  flutter: [0.24, (t, { noise, low }) => (low(0, noise(), 4200) - low(1, noise(), 900)) * Math.max(0, Math.sin(TAU * 27 * t)) ** 2 * Math.sin((Math.PI * t) / 0.24)],
  thud: [0.22, (t, { noise, low }) => low(0, noise(), 500) * fade(t, 40) * 1.6 + ring(t, 96, 28) + ring(t, 210, 60) * 0.35],
  pick: [0.12, (t, { noise, low }) => (low(0, noise(), 3000) - low(1, noise(), 700)) * bell(t, 0.035, 2600) + after(t, 0.05, (s) => low(2, noise(), 400) * fade(s, 70))],
  rustle: [0.55, (t, { noise, low }) => (noise() - low(0, noise(), 2200)) * grains(t)],
  rest: [0.36, (t, { noise, low }) => ring(t, 68, 14) + ring(t, 142, 26) * 0.5 + low(0, noise(), 500) * fade(t, 40) + ring(t, 1180, 60) * 0.12],
  tick: [0.07, (t, { noise }) => ring(t, 2100, 150) + ring(t, 3400, 220) * 0.5 + noise() * fade(t, 900) * 0.4],
  rails: [2, (t, { noise, low }) => low(1, low(0, noise(), 220), 220) * 3 + Math.sin(TAU * 310 * t) * 0.09 * (0.6 + 0.4 * Math.sin(TAU * 2 * t))
    + Math.sin(TAU * 523 * t) * 0.04 + low(2, noise(), 1200) * fade(t % 0.25, 90) * 0.3, { loop: true }],
  air: [8, (t, { noise, low }) => low(0, noise(), 600) - low(1, noise(), 90) + low(3, low(2, noise(), 140), 140) * 1.2, { loop: true }],
  morning: [12, (t, { noise, low }) => (low(0, noise(), 900) - low(1, noise(), 120)) * 0.55
    + low(3, low(2, noise(), 110), 110) * (1.6 + 0.5 * Math.sin((TAU * t) / 6)) + birds(t) * 0.16, { loop: true }],
};

function raw(rate, seconds, work) {
  const data = new Float32Array(Math.round(rate * seconds));
  const random = createRandom(data.length);
  const lows = [];
  let phase = 0;
  const tools = {
    noise: () => random() * 2 - 1,
    low: (k, value, hz) => (lows[k] = (lows[k] ?? 0) + (value - (lows[k] ?? 0)) * Math.min(1, (TAU * hz) / rate)),
    sweep: (hz) => Math.sin((phase += (TAU * hz) / rate)),
  };
  for (let i = 0; i < data.length; i++) data[i] = work(i / rate, tools);
  return data;
}

function echoed(data, rate, echoes) {
  const out = Float32Array.from(data);
  for (const [late, share] of echoes) {
    const shift = Math.round(late * rate);
    let dull = 0;
    for (let i = shift; i < out.length; i++) {
      dull += (data[i - shift] - dull) * Math.min(1, (TAU * 2600) / rate);
      out[i] += dull * share;
    }
  }
  return out;
}

// The end is folded into the beginning, because a loop that jumps back clicks each time round.
function looped(rate, seconds, work) {
  const long = raw(rate, seconds + SEAM, work);
  const data = long.slice(0, Math.round(rate * seconds));
  const seam = long.length - data.length;
  for (let i = 0; i < seam; i++) {
    const k = ((i / seam) * Math.PI) / 2;
    data[i] = data[i] * Math.sin(k) + long[data.length + i] * Math.cos(k);
  }
  return data;
}

export const loops = (name) => !!SOUNDS[name][2]?.loop;

export function samplesOf(name, rate) {
  const [seconds, work, { loop = false, echoes = null } = {}] = SOUNDS[name];
  let data = loop ? looped(rate, seconds, work) : raw(rate, seconds, work);
  if (echoes) data = echoed(data, rate, echoes);
  if (!loop) for (let i = 0; i < data.length; i++) data[i] *= Math.min(1, (i / rate) * 1500) * Math.min(1, ((data.length - 1 - i) / rate) * 60);
  let peak = 0;
  for (const value of data) peak = Math.max(peak, Math.abs(value));
  for (let i = 0; i < data.length; i++) data[i] /= peak || 1;
  return data;
}
