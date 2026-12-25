import { createRandom } from '../sim/random.js';

const TAU = Math.PI * 2;

function tone(rate, seconds, work) {
  const data = new Float32Array(Math.round(rate * seconds));
  const random = createRandom(data.length);
  const state = { phase: 0, low: 0, noise: () => random() * 2 - 1 };
  const sweep = (hz) => Math.sin((state.phase += (TAU * hz) / rate));
  const lowpass = (value, hz) => (state.low += (value - state.low) * Math.min(1, (TAU * hz) / rate));
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    data[i] = work(t, { sweep, lowpass, noise: state.noise }) * Math.min(1, t * 900) * Math.min(1, (seconds - t) * 60);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < data.length; i++) data[i] /= peak || 1;
  return data;
}

const fade = (t, k) => Math.exp(-t * k);

export const SOUNDS = {
  shot: [0.5, (t, { sweep, lowpass, noise }) => sweep(90 + 620 * fade(t, 22)) * fade(t, 9) + lowpass(noise(), 5200) * fade(t, 45) * 0.9],
  theirShot: [0.6, (t, { sweep, lowpass, noise }) => sweep(55 + 330 * fade(t, 16)) * fade(t, 7) + lowpass(noise(), 2200) * fade(t, 30) * 0.8],
  pass: [0.45, (t, { lowpass, noise }) => lowpass(noise(), 300 + 4200 * Math.exp(-((t - 0.16) ** 2) * 160)) * Math.exp(-((t - 0.17) ** 2) * 90)],
  wall: [0.4, (t, { sweep, lowpass, noise }) => lowpass(noise(), 3400) * fade(t, 28) + sweep(170) * fade(t, 18) * 0.5],
  ember: [1.6, (t, { sweep, lowpass, noise }) => (sweep(720 - 380 * t) * 0.35 + lowpass(noise(), 6000) * (noise() > 0.86 ? 1 : 0.05)) * fade(t, 2.6)],
  hit: [1.4, (t, { sweep, lowpass, noise }) => sweep(38 + 180 * fade(t, 8)) * fade(t, 2.8) + lowpass(noise(), 700) * fade(t, 10) * 0.8],
};

export function samplesOf(name, rate) {
  const [seconds, work] = SOUNDS[name];
  return tone(rate, seconds, work);
}
