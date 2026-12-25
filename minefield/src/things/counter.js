import { MINUS } from './numerals.js';

export const TURN = 0.22;
export const BACK = 0.5;
// Four degrees of the drum, in the 98 that one numeral takes.
const OVER = 0.041;

export function digitsOf(value) {
  if (value < 0) {
    const n = Math.min(99, -value);
    return [MINUS, Math.floor(n / 10), n % 10];
  }
  const n = Math.min(999, value);
  return [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
}

export const ringsOf = (signed) => [signed ? 11 : 10, 10, 10];

const clamp = (v) => Math.min(1, Math.max(0, v));

function catching(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.75) return (1 + OVER) * (t / 0.75) ** 2;
  return 1 + OVER * (1 - ((t - 0.75) / 0.25) ** 2);
}

export function shownAt(value, changedAt, now, was = value, signed = false) {
  const rings = ringsOf(signed);
  const from = digitsOf(was);
  const to = digitsOf(value);
  const since = now - changedAt;
  const counting = Math.abs(value - was) === 1;
  return from.map((face, i) => {
    const ring = rings[i];
    let delta = (((to[i] - face) % ring) + ring) % ring;
    if (delta > ring / 2) delta -= ring;
    if (delta === 0) return to[i];
    if (!counting) {
      const t = clamp(since / BACK);
      return t >= 1 ? to[i] : face + delta * t * t * (3 - 2 * t);
    }
    // The higher drums are taken along by the units in the last half of their turn, as in a real counter.
    const t = i === 2 ? since / TURN : (since / TURN - 0.5) * 2;
    return t >= 1 ? to[i] : face + delta * catching(t);
  });
}
